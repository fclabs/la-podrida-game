"""``play-train``: the three per-card value models (spec 20 FR-2021).

Reads the Parquet files of ``play-extract`` and fits scikit-learn
``HistGradientBoostingRegressor`` models on ``y`` (the seat's hand points):
``trump`` (trump rows), ``notrump`` (no-trump rows) and ``single`` (both; ``no_trump``
is one of the inputs). Per model a grid of ``max_iter`` x ``max_leaf_nodes`` is fitted;
the winner has the lowest validation MSE among the cells whose exported JSON fits
``MAX_JSON_BYTES`` (ties go to the smaller file). For the winner the test MSE and the
test MSE of a state-only baseline (same cell, the State group only) are reported.

Every estimator is trained on all 29 ``PLAY_FEATURE_NAMES`` columns in that order
(float32 values, so the exported ``Math.fround`` thresholds are exact). The JSON size
used in the selection is computed from the same tree layout ``play-export`` will write
(see ``estimate_json_bytes``), so training does not need the export step.
"""

from __future__ import annotations

import itertools
import json
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

import joblib
import numpy as np
import polars as pl
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor

from bid_model.export import dump_model as dump_json
from bid_model.io import BidModelError
from bid_model.play_features import (
    PLAY_FEATURE_NAMES,
    PLAY_FEATURES_VERSION,
    state_slice,
)
from bid_model.q4_model import _head_dict

__all__ = [
    "GRID",
    "MAX_JSON_BYTES",
    "METADATA_RESERVE_BYTES",
    "MODEL_NAMES",
    "REPORT_FILE",
    "SMOKE_CELL",
    "CellFit",
    "ModelResult",
    "PlayTrainResult",
    "estimate_json_bytes",
    "select_cell",
    "train_play",
]

MODEL_NAMES: Final[tuple[str, ...]] = ("trump", "notrump", "single")
REPORT_FILE: Final[str] = "report.json"
RANDOM_STATE: Final[int] = 1
MAX_JSON_BYTES: Final[int] = 1_500_000
# Bytes reserved on top of the tree layout for the header fields play-export may add
# (provenance, metrics): the estimate is therefore an upper bound of the final file
# as long as those fields stay below this reserve.
METADATA_RESERVE_BYTES: Final[int] = 4096
LEARNING_RATE: Final[float] = 0.08
MIN_SAMPLES_LEAF: Final[int] = 200
GRID: Final[tuple[tuple[int, ...], tuple[int, ...]]] = ((200, 400), (15, 31))
SMOKE_CELL: Final[tuple[int, int]] = (20, 15)
_SPLIT_CODES: Final[dict[str, int]] = {"train": 0, "validation": 1, "test": 2}

SizeFn = Callable[[Any, str], int]


def estimate_json_bytes(est: Any, name: str) -> int:
    """Size of the model file ``play-export`` will write for ``est``, in bytes.

    The tree layout is exactly that of the bid Q models (``base_score`` and, per tree,
    ``feature``, ``threshold`` (largest float32 <= scikit-learn's threshold, so that
    ``Math.fround(x) <= threshold`` agrees), ``left``, ``right``, ``value``), written
    with ``export.dump_model``; plus ``METADATA_RESERVE_BYTES`` for header fields.
    """
    doc = {
        "model_version": 1,
        "kind": "gbm-play",
        "model": name,
        "features_version": PLAY_FEATURES_VERSION,
        "feature_names": list(PLAY_FEATURE_NAMES),
        **_head_dict(est),
    }
    return len(dump_json(doc).encode()) + METADATA_RESERVE_BYTES


@dataclass(frozen=True, slots=True)
class CellFit:
    """One fitted grid cell: its parameters, validation MSE and exported JSON size."""

    max_iter: int
    max_leaf_nodes: int
    validation_mse: float
    json_bytes: int


def select_cell(fits: Sequence[CellFit], max_bytes: int | None) -> int | None:
    """Index of the winning cell: lowest validation MSE among those with
    ``json_bytes <= max_bytes`` (no size limit when ``None``); ties go to the smaller
    file, then to the earlier cell. ``None`` when no cell fits."""
    fitting = [
        i for i, f in enumerate(fits) if max_bytes is None or f.json_bytes <= max_bytes
    ]
    if not fitting:
        return None
    return min(fitting, key=lambda i: (fits[i].validation_mse, fits[i].json_bytes, i))


@dataclass(frozen=True, slots=True)
class ModelResult:
    name: str
    chosen: CellFit
    test_mse: float
    baseline_test_mse: float
    rows: tuple[int, int, int]  # train, validation, test
    cells: tuple[CellFit, ...]

    @property
    def beats_baseline(self) -> bool:
        return self.test_mse < self.baseline_test_mse


@dataclass(frozen=True, slots=True)
class PlayTrainResult:
    models: tuple[ModelResult, ...]


def _mse(pred: np.ndarray, target: np.ndarray) -> float:
    return float(np.mean((pred - target) ** 2))


def _regressor(max_iter: int, max_leaf_nodes: int) -> HistGradientBoostingRegressor:
    return HistGradientBoostingRegressor(
        loss="squared_error",
        max_iter=max_iter,
        max_leaf_nodes=max_leaf_nodes,
        learning_rate=LEARNING_RATE,
        min_samples_leaf=MIN_SAMPLES_LEAF,
        early_stopping=False,
        random_state=RANDOM_STATE,
    )


@dataclass(frozen=True, slots=True)
class _Data:
    x: np.ndarray  # float32, PLAY_FEATURE_NAMES columns
    y: np.ndarray  # float64
    no_trump: np.ndarray  # bool
    split: np.ndarray  # int8: 0 train, 1 validation, 2 test


def _load(features_dir: Path) -> _Data:
    """Reads the needed columns of every Parquet file once, features as float32."""
    files = sorted(features_dir.glob("*.parquet"))
    if not files:
        raise BidModelError(f"no *.parquet files under {features_dir}")
    frame = (
        pl.scan_parquet(files)
        .select(
            (pl.col("regime") == "no_trump").alias("is_no_trump_row"),
            pl.col("split")
            .replace_strict(_SPLIT_CODES, return_dtype=pl.Int8)
            .alias("split"),
            *[pl.col(n).cast(pl.Float32) for n in PLAY_FEATURE_NAMES],
            pl.col("y").cast(pl.Float64),
        )
        .collect()
    )
    return _Data(
        x=np.ascontiguousarray(frame.select(PLAY_FEATURE_NAMES).to_numpy()),
        y=frame["y"].to_numpy(),
        no_trump=frame["is_no_trump_row"].to_numpy(),
        split=frame["split"].to_numpy(),
    )


def _train_model(
    name: str,
    data: _Data,
    cells: Sequence[tuple[int, int]],
    max_bytes: int | None,
    size_of: SizeFn,
    out: Path,
    echo: Callable[[str], None],
) -> ModelResult:
    keep = {
        "trump": ~data.no_trump,
        "notrump": data.no_trump,
        "single": np.ones_like(data.no_trump),
    }[name]
    parts: list[tuple[np.ndarray, np.ndarray]] = []
    for code in range(3):
        idx = np.flatnonzero(keep & (data.split == code))
        if idx.size == 0:
            split = next(k for k, v in _SPLIT_CODES.items() if v == code)
            raise BidModelError(f"model {name}: the {split} split has no rows")
        parts.append((data.x[idx], data.y[idx]))
    (x_tr, y_tr), (x_va, y_va), (x_te, y_te) = parts
    rows = (len(y_tr), len(y_va), len(y_te))
    echo(f"play-train: {name} rows train={rows[0]} validation={rows[1]} test={rows[2]}")

    fits: list[CellFit] = []
    estimators: list[Any] = []
    for max_iter, max_leaf_nodes in cells:
        est = _regressor(max_iter, max_leaf_nodes).fit(x_tr, y_tr)
        fit = CellFit(
            max_iter,
            max_leaf_nodes,
            _mse(est.predict(x_va), y_va),
            size_of(est, name),
        )
        echo(
            f"play-train: {name} cell max_iter={max_iter} "
            f"max_leaf_nodes={max_leaf_nodes} "
            f"validation_mse={fit.validation_mse:.6f} json_bytes={fit.json_bytes}"
        )
        fits.append(fit)
        estimators.append(est)
    best = select_cell(fits, max_bytes)
    if best is None:
        raise BidModelError(
            f"model {name}: no grid cell fits {max_bytes} bytes "
            f"(smallest {min(f.json_bytes for f in fits)})"
        )
    chosen, est = fits[best], estimators[best]
    test_mse = _mse(est.predict(x_te), y_te)

    cols = state_slice()
    baseline = _regressor(chosen.max_iter, chosen.max_leaf_nodes).fit(
        x_tr[:, cols], y_tr
    )
    baseline_mse = _mse(baseline.predict(x_te[:, cols]), y_te)
    joblib.dump(est, out / f"{name}.joblib")
    echo(
        f"play-train: {name} chosen max_iter={chosen.max_iter} "
        f"max_leaf_nodes={chosen.max_leaf_nodes} test_mse={test_mse:.6f} "
        f"state_only_baseline_test_mse={baseline_mse:.6f}"
    )
    if not test_mse < baseline_mse:
        echo(
            f"play-train: warning: {name} test MSE is not below its state-only "
            "baseline (play-export will refuse this model)"
        )
    return ModelResult(name, chosen, test_mse, baseline_mse, rows, tuple(fits))


def _cell_dict(fit: CellFit, max_bytes: int | None) -> dict[str, Any]:
    return {
        "max_iter": fit.max_iter,
        "max_leaf_nodes": fit.max_leaf_nodes,
        "validation_mse": fit.validation_mse,
        "json_bytes_estimate": fit.json_bytes,
        "fits": max_bytes is None or fit.json_bytes <= max_bytes,
    }


def train_play(  # noqa: PLR0913
    features_dir: Path,
    out: Path,
    run_ids: Sequence[str] = (),
    smoke: bool = False,
    size_of: SizeFn = estimate_json_bytes,
    max_bytes: int = MAX_JSON_BYTES,
    echo: Callable[[str], None] = print,
) -> PlayTrainResult:
    """Trains ``trump``, ``notrump`` and ``single``; writes ``<name>.joblib`` and
    ``report.json`` to ``out``. ``smoke`` fits the single cell ``SMOKE_CELL`` and does
    not enforce the size limit."""
    data = _load(features_dir)
    cells = [SMOKE_CELL] if smoke else list(itertools.product(GRID[0], GRID[1]))
    limit = None if smoke else max_bytes
    out.mkdir(parents=True, exist_ok=True)
    for stale in (*out.glob("*.joblib"), out / REPORT_FILE):
        stale.unlink(missing_ok=True)
    results = tuple(
        _train_model(name, data, cells, limit, size_of, out, echo)
        for name in MODEL_NAMES
    )
    report = {
        "report_version": 1,
        "smoke": smoke,
        "run_ids": list(run_ids),
        "random_state": RANDOM_STATE,
        "sklearn": sklearn.__version__,
        "numpy": np.__version__,
        "features_version": PLAY_FEATURES_VERSION,
        "feature_names": list(PLAY_FEATURE_NAMES),
        "state_feature_count": len(PLAY_FEATURE_NAMES[state_slice()]),
        "grid": {
            "max_iter": list(GRID[0]) if not smoke else [SMOKE_CELL[0]],
            "max_leaf_nodes": list(GRID[1]) if not smoke else [SMOKE_CELL[1]],
            "learning_rate": LEARNING_RATE,
            "min_samples_leaf": MIN_SAMPLES_LEAF,
        },
        "max_json_bytes": None if smoke else max_bytes,
        "metadata_reserve_bytes": METADATA_RESERVE_BYTES,
        "models": {
            r.name: {
                "file": f"{r.name}.joblib",
                "rows": dict(zip(("train", "validation", "test"), r.rows, strict=True)),
                "cells": [_cell_dict(c, limit) for c in r.cells],
                "chosen": {
                    "max_iter": r.chosen.max_iter,
                    "max_leaf_nodes": r.chosen.max_leaf_nodes,
                },
                "validation_mse": r.chosen.validation_mse,
                "json_bytes_estimate": r.chosen.json_bytes,
                "test_mse": r.test_mse,
                "baseline_test_mse": r.baseline_test_mse,
                "beats_baseline": r.beats_baseline,
            }
            for r in results
        },
    }
    (out / REPORT_FILE).write_text(json.dumps(report, indent=1) + "\n")
    echo(f"play-train: wrote {out}")
    return PlayTrainResult(results)
