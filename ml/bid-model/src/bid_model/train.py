"""``train``: decision-tree regressor, calibration and metrics (spec FR-1540..1544)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

import numpy as np
import polars as pl
import sklearn
from sklearn.tree import DecisionTreeRegressor

from bid_model.export import (
    MODEL_FILE,
    MODEL_VERSION,
    SAMPLE_FILE,
    TRAIN_FAILED_FILE,
    dump_model,
    tree_arrays,
)
from bid_model.features import FEATURE_NAMES, FEATURES_VERSION, fnv1a32
from bid_model.io import BidModelError

__all__ = [
    "DEFAULT_GRID",
    "MAX_JSON_BYTES",
    "MSE_RATIO_LIMIT",
    "SMOKE_GRID",
    "TrainResult",
    "calibrate",
    "split_buckets",
    "train",
]

Grid = Sequence[tuple[int, int]]  # (max_leaf_nodes, min_samples_leaf)

DEFAULT_GRID: Final[tuple[tuple[int, int], ...]] = tuple(
    (leaves, min_leaf)
    for leaves in (256, 512, 1024, 2048, 4096)
    for min_leaf in (50, 200, 1000)
)
SMOKE_GRID: Final[tuple[tuple[int, int], ...]] = ((64, 20),)
MAX_JSON_BYTES: Final[int] = 600_000
MSE_RATIO_LIMIT: Final[float] = 0.9
SAMPLE_ROWS: Final[int] = 10_000
MIN_CALIBRATION_ROWS: Final[int] = 500
_METRICS_FILE: Final[str] = "metrics.json"
# Worst-case stand-in for the three metrics floats when estimating the file size.
_SIZE_PLACEHOLDER: Final[float] = -0.12345678901234567


@dataclass(frozen=True, slots=True)
class TrainResult:
    max_leaf_nodes: int
    min_samples_leaf: int
    leaves: int
    validation_mse: float
    test_mse: float
    best_comparison_mse: float
    mse_ratio: float
    accepted: bool  # False when FR-1544 failed (only reachable outside --smoke)


def split_buckets(game_ids: Sequence[str]) -> np.ndarray:
    """``fnv1a32(game_id) % 100`` per row (0-79 train, 80-89 validation, 90+ test)."""
    cache: dict[str, int] = {}
    out = np.empty(len(game_ids), dtype=np.int64)
    for i, game_id in enumerate(game_ids):
        bucket = cache.get(game_id)
        if bucket is None:
            bucket = cache[game_id] = fnv1a32(game_id) % 100
        out[i] = bucket
    return out


def _round_half_up(values: np.ndarray) -> np.ndarray:
    return np.floor(values + 0.5)


def _hits(pred: np.ndarray, cards: np.ndarray, y: np.ndarray, delta: float) -> float:
    guess = np.clip(_round_half_up(pred + delta), 0, cards)
    return float(np.mean(guess == y))


def calibrate(
    pred: np.ndarray, cards_dealt: np.ndarray, y: np.ndarray, all_cards: Sequence[int]
) -> dict[str, float]:
    """Per ``cards_dealt`` offset maximizing the validation exact-hit rate (FR-1541).

    Offsets are integer tenths -5..5; ties go to the smallest ``|t|`` then the
    lower ``t``; ``0.0`` when fewer than 500 validation rows have that value.
    """
    out: dict[str, float] = {}
    for cards in sorted(set(all_cards)):
        mask = cards_dealt == cards
        best = 0
        if int(mask.sum()) >= MIN_CALIBRATION_ROWS:
            p, d, t = pred[mask], cards_dealt[mask], y[mask]
            best = min(
                range(-5, 6),
                key=lambda tenth: (-_hits(p, d, t, tenth / 10), abs(tenth), tenth),
            )
        out[str(cards)] = best / 10
    return out


def _scores(y: np.ndarray, value: np.ndarray, guess: np.ndarray) -> dict[str, float]:
    """MSE and MAE of the continuous ``value``; exact-hit rate of integer ``guess``."""
    err = value - y
    return {
        "mse": float(np.mean(err**2)),
        "mae": float(np.mean(np.abs(err))),
        "hit_rate": float(np.mean(guess == y)),
    }


def _read_natural(features_dir: Path) -> pl.DataFrame:
    files = sorted((features_dir / "natural").glob("*.parquet"))
    if not files:
        raise BidModelError(f"no natural/*.parquet files under {features_dir}")
    frame = pl.concat([pl.read_parquet(f) for f in files])
    if frame.height == 0:
        raise BidModelError(f"{features_dir}/natural has no rows")
    return frame


def _model_dict(
    estimator: DecisionTreeRegressor,
    calibration: dict[str, float],
    runs: list[str],
    rows: int,
    seed: int,
    metrics: dict[str, float],
) -> dict[str, Any]:
    return {
        "model_version": MODEL_VERSION,
        "features_version": FEATURES_VERSION,
        "feature_names": list(FEATURE_NAMES),
        "tree": tree_arrays(estimator),
        "calibration": calibration,
        "trained_on": {
            "runs": runs,
            "rows": rows,
            "seed": seed,
            "sklearn": sklearn.__version__,
            "numpy": np.__version__,
        },
        "metrics": metrics,
    }


def _json_bytes(model: dict[str, Any]) -> int:
    return len(dump_model(model).encode("utf-8"))


def _clear(out: Path) -> None:
    for name in (MODEL_FILE, _METRICS_FILE, SAMPLE_FILE, TRAIN_FAILED_FILE):
        (out / name).unlink(missing_ok=True)


def train(
    features_dir: Path,
    out: Path,
    seed: int = 1,
    smoke: bool = False,
    runs: Sequence[str] = (),
    grid: Grid | None = None,
    max_json_bytes: int = MAX_JSON_BYTES,
) -> TrainResult:
    """Trains on ``features_dir/natural``; writes ``model.json``, ``metrics.json``
    and ``test-sample.parquet`` to ``out``.

    Raises ``BidModelError`` (after writing ``metrics.json`` and the
    ``train-failed.txt`` marker) when the FR-1544 threshold is missed, unless
    ``smoke``; raises it when no grid cell fits ``max_json_bytes``.
    """
    frame = _read_natural(features_dir)
    out.mkdir(parents=True, exist_ok=True)
    _clear(out)
    cells = list(grid if grid is not None else (SMOKE_GRID if smoke else DEFAULT_GRID))

    bucket = split_buckets(frame["game_id"].to_list())
    x_all = frame.select(FEATURE_NAMES).cast(pl.Float64).to_numpy()
    y_all = frame["y"].to_numpy().astype(np.float64)
    cards_all = frame["cards_dealt"].to_numpy()
    n_all = frame["n_players"].to_numpy()
    est_all = frame["est_baseline"].to_numpy()
    masks = {
        "train": bucket < 80,
        "validation": (bucket >= 80) & (bucket < 90),
        "test": bucket >= 90,
    }
    for name, mask in masks.items():
        if not mask.any():
            raise BidModelError(f"the {name} split has no rows")
    tr, va, te = masks["train"], masks["validation"], masks["test"]

    # Grid search by validation MSE; the size cap is checked on the real JSON.
    chosen: tuple[float, int, int, DecisionTreeRegressor, dict[str, float]] | None = (
        None
    )
    grid_report: list[dict[str, Any]] = []
    placeholder = {
        key: _SIZE_PLACEHOLDER for key in ("test_mse", "test_mae", "test_hit_rate")
    }
    for max_leaf_nodes, min_samples_leaf in cells:
        estimator = DecisionTreeRegressor(
            criterion="squared_error",
            max_leaf_nodes=max_leaf_nodes,
            min_samples_leaf=min_samples_leaf,
            random_state=seed,
        ).fit(x_all[tr], y_all[tr])
        pred_va = estimator.predict(x_all[va])
        val_mse = float(np.mean((pred_va - y_all[va]) ** 2))
        calibration = calibrate(pred_va, cards_all[va], y_all[va], cards_all.tolist())
        size = _json_bytes(
            _model_dict(
                estimator, calibration, list(runs), frame.height, seed, placeholder
            )
        )
        fits = size <= max_json_bytes
        grid_report.append(
            {
                "max_leaf_nodes": max_leaf_nodes,
                "min_samples_leaf": min_samples_leaf,
                "validation_mse": val_mse,
                "json_bytes": size,
                "fits": fits,
            }
        )
        if fits and (chosen is None or val_mse < chosen[0]):
            chosen = (val_mse, max_leaf_nodes, min_samples_leaf, estimator, calibration)
    if chosen is None:
        raise BidModelError(
            f"no grid cell fits {max_json_bytes} bytes of JSON (smallest: "
            f"{min(r['json_bytes'] for r in grid_report)})"
        )
    val_mse, max_leaf_nodes, min_samples_leaf, estimator, calibration = chosen

    # Test metrics for (a) tree, (b) est_baseline, (c) per-(n_players, cards) mean.
    pred_te = estimator.predict(x_all[te])
    y_te, cards_te = y_all[te], cards_all[te]
    delta_te = np.array([calibration[str(c)] for c in cards_te.tolist()])
    tree_pred = np.clip(_round_half_up(pred_te + delta_te), 0, cards_te)
    est_pred = np.clip(_round_half_up(est_all[te]), 0, cards_te)
    means = (
        frame.filter(pl.Series(tr))
        .group_by("n_players", "cards_dealt")
        .agg(pl.col("y").mean().alias("mean_y"))
    )
    global_mean = float(y_all[tr].mean())
    lookup = {(int(n), int(c)): float(m) for n, c, m in means.rows()}
    group_mean = np.array(
        [
            lookup.get((int(n), int(c)), global_mean)
            for n, c in zip(n_all[te], cards_te, strict=True)
        ]
    )
    mean_pred = np.clip(_round_half_up(group_mean), 0, cards_te)

    def block(mask: np.ndarray) -> dict[str, Any]:
        y_m = y_te[mask]
        return {
            "tree": _scores(y_m, pred_te[mask], tree_pred[mask]),
            "est_baseline": _scores(y_m, est_pred[mask], est_pred[mask]),
            "group_mean": _scores(y_m, group_mean[mask], mean_pred[mask]),
        }

    overall = block(np.ones(len(y_te), dtype=bool))
    best_other = min(overall["est_baseline"]["mse"], overall["group_mean"]["mse"])
    test_mse = overall["tree"]["mse"]
    ratio = test_mse / best_other if best_other > 0 else float("inf")
    accepted = ratio <= MSE_RATIO_LIMIT
    per_cards = {
        str(c): {"rows": int((cards_te == c).sum()), **block(cards_te == c)}
        for c in sorted(set(cards_te.tolist()))
    }
    metrics_doc = {
        "rows": {name: int(mask.sum()) for name, mask in masks.items()},
        "chosen": {
            "max_leaf_nodes": max_leaf_nodes,
            "min_samples_leaf": min_samples_leaf,
            "leaves": int(estimator.get_n_leaves()),
            "validation_mse": val_mse,
        },
        "test": overall,
        "mse_ratio": ratio,
        "mse_ratio_limit": MSE_RATIO_LIMIT,
        "accepted": accepted,
        "per_cards_dealt": per_cards,
        "grid": grid_report,
        "calibration": calibration,
    }
    (out / _METRICS_FILE).write_text(
        json.dumps(metrics_doc, indent=1, allow_nan=False) + "\n", encoding="utf-8"
    )

    # The 10,000-row sample for the export self-check (and the fixture).
    test_idx = np.flatnonzero(te)
    rng = np.random.default_rng([seed, 2])
    picked = np.sort(rng.permutation(len(test_idx))[:SAMPLE_ROWS])
    sample = frame[test_idx[picked].tolist()].select(
        "game_id", "hand_index", "seat", *FEATURE_NAMES, "y"
    )
    sample = sample.with_columns(
        pl.Series("prediction", pred_te[picked], dtype=pl.Float64)
    )
    sample.write_parquet(out / SAMPLE_FILE)

    result = TrainResult(
        max_leaf_nodes=max_leaf_nodes,
        min_samples_leaf=min_samples_leaf,
        leaves=int(estimator.get_n_leaves()),
        validation_mse=val_mse,
        test_mse=test_mse,
        best_comparison_mse=best_other,
        mse_ratio=ratio,
        accepted=accepted,
    )
    if not accepted and not smoke:
        message = (
            f"tree test MSE {test_mse:.4f} is {ratio:.1%} of the best comparison "
            f"{best_other:.4f} (limit {MSE_RATIO_LIMIT:.0%})"
        )
        (out / TRAIN_FAILED_FILE).write_text(message + "\n", encoding="utf-8")
        raise BidModelError(message)

    model = _model_dict(
        estimator,
        calibration,
        list(runs),
        frame.height,
        seed,
        {
            "test_mse": test_mse,
            "test_mae": overall["tree"]["mae"],
            "test_hit_rate": overall["tree"]["hit_rate"],
        },
    )
    (out / MODEL_FILE).write_text(dump_model(model), encoding="utf-8")
    return result
