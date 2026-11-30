"""Q model (``tree-bid-v2``): extract, train and export (gradient-boosted trees).

The model predicts the points a seat scores in a hand from the situation features and the
candidate bid; the strategy bids the legal bid with the highest prediction. Training rows
come from ``--record bids`` runs of ``tree-bid-v1-explore`` (every seat plays ``to-bid``).
"""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

import numpy as np
import polars as pl
import sklearn
from sklearn.ensemble import HistGradientBoostingRegressor

from bid_model.export import dump_model as dump_json
from bid_model.features import BidInput, fnv1a32
from bid_model.features_v2 import (
    BID_FEATURE_NAMES,
    FEATURE_NAMES_V2,
    FEATURES_V2_VERSION,
    bid_candidate_features,
    bid_features_v2,
)
from bid_model.io import (
    BidModelError,
    Q_DECISION_COLUMNS,
    iter_bid_shards,
    load_run,
    verify_run,
)

__all__ = ["extract_q", "export_q", "train_q", "walk_q"]

Q_MODEL_FILE: Final[str] = "q-model.json"
Q_METRICS_FILE: Final[str] = "q-metrics.json"
INPUT_NAMES: Final[tuple[str, ...]] = (*FEATURE_NAMES_V2, *BID_FEATURE_NAMES)
KEYS: Final[tuple[str, ...]] = ("game_id", "hand_index", "seat")
MAX_JSON_BYTES: Final[int] = 2_500_000


# --------------------------------------------------------------------------- extract
@dataclass(frozen=True, slots=True)
class QExtractSummary:
    rows: int
    candidates: int


def extract_q(
    run_ids: Sequence[str],
    datasets: Path,
    out: Path,
    fraction: float = 0.4,
    seed: int = 1,
) -> QExtractSummary:
    """Writes ``out/*.parquet``: key columns, the 43 model inputs, ``y`` (points), ``tricks``.

    Every row of a run is a ``to-bid`` row; ``fraction`` of them are kept (uniformly).
    """
    if not 0 < fraction <= 1:
        raise BidModelError("--fraction must be in (0, 1]")
    runs = [load_run(datasets, r) for r in run_ids]
    for run in runs:
        verify_run(run)
    out.mkdir(parents=True, exist_ok=True)
    for stale in out.glob("*.parquet"):
        stale.unlink()
    kept = candidates = 0
    for run_index, run in enumerate(runs):
        for shard, rows in iter_bid_shards(run, Q_DECISION_COLUMNS):
            rows = rows.filter(pl.col("play_mode") == "to-bid")
            candidates += rows.height
            rng = np.random.default_rng([seed, run_index, shard])
            rows = rows.filter(pl.Series(rng.random(rows.height) < fraction))
            if rows.height == 0:
                continue
            width = len(INPUT_NAMES)
            matrix = np.empty((rows.height, width), dtype=np.float64)
            cols = rows.select(
                "cards_dealt", "dealer", "seat", "trump_card", "your_hand",
                "bids_so_far", "hand_bid",
            ).rows()  # fmt: skip
            for i, (cards, dealer, seat, trump, hand, bids, bid) in enumerate(cols):
                x = bid_features_v2(
                    BidInput(len(bids), cards, dealer, seat, trump, hand, bids)
                )
                matrix[i] = [*x, *bid_candidate_features(x, bid)]
            frame = pl.DataFrame(
                [rows[k] for k in KEYS]
                + [pl.Series(n, matrix[:, j]) for j, n in enumerate(INPUT_NAMES)]
                + [
                    rows["hand_points"].alias("y"),
                    rows["hand_tricks_won"].alias("tricks"),
                ]
            )
            frame.write_parquet(out / f"{run.run_id}-{shard:05d}.parquet")
            kept += frame.height
    return QExtractSummary(rows=kept, candidates=candidates)


# --------------------------------------------------------------------------- train
@dataclass(frozen=True, slots=True)
class QTrainResult:
    iterations: int
    max_leaf_nodes: int
    validation_mse: float
    test_mse: float
    baseline_mse: float
    json_bytes: int


def _split(game_ids: Sequence[str]) -> np.ndarray:
    cache: dict[str, int] = {}
    out = np.empty(len(game_ids), dtype=np.int64)
    for i, g in enumerate(game_ids):
        b = cache.get(g)
        if b is None:
            b = cache[g] = fnv1a32(g) % 100
        out[i] = b
    return out


def _tree_arrays(predictor: Any) -> dict[str, list[Any]]:
    nodes = predictor.nodes
    leaf = nodes["is_leaf"].astype(bool)
    return {
        "feature": [-2 if lf else int(f) for lf, f in zip(leaf, nodes["feature_idx"])],
        "threshold": [0.0 if lf else float(t) for lf, t in zip(leaf, nodes["num_threshold"])],
        "left": [-1 if lf else int(v) for lf, v in zip(leaf, nodes["left"])],
        "right": [-1 if lf else int(v) for lf, v in zip(leaf, nodes["right"])],
        "value": [float(v) for v in nodes["value"]],
    }


def walk_q(model: dict[str, Any], x: Sequence[float]) -> float:
    """Plain-Python prediction from a model dict (mirrors the TypeScript walker)."""
    total = float(model["base_score"])
    for t in model["trees"]:
        node = 0
        while t["feature"][node] != -2:
            node = t["left"][node] if x[t["feature"][node]] <= t["threshold"][node] else t["right"][node]
        total += t["value"][node]
    return total


def train_q(
    features_dir: Path,
    out: Path,
    seed: int = 1,
    runs: Sequence[str] = (),
    max_iter: int = 400,
    max_leaf_nodes: int = 31,
    learning_rate: float = 0.08,
    min_samples_leaf: int = 200,
    smoke: bool = False,
) -> QTrainResult:
    files = sorted(features_dir.glob("*.parquet"))
    if not files:
        raise BidModelError(f"no *.parquet files under {features_dir}")
    frame = pl.concat([pl.read_parquet(f) for f in files])
    bucket = _split(frame["game_id"].to_list())
    x = frame.select(INPUT_NAMES).to_numpy()
    y = frame["y"].to_numpy().astype(np.float64)
    tr, va, te = bucket < 80, (bucket >= 80) & (bucket < 90), bucket >= 90
    if not (tr.any() and va.any() and te.any()):
        raise BidModelError("a split has no rows")

    est = HistGradientBoostingRegressor(
        loss="squared_error",
        max_iter=max_iter,
        max_leaf_nodes=max_leaf_nodes,
        learning_rate=learning_rate,
        min_samples_leaf=min_samples_leaf,
        l2_regularization=1.0,
        early_stopping=False,
        random_state=seed,
    ).fit(x[tr], y[tr])
    mse = lambda p, t: float(np.mean((p - t) ** 2))  # noqa: E731
    val_mse = mse(est.predict(x[va]), y[va])
    pred_te = est.predict(x[te])
    test_mse = mse(pred_te, y[te])
    # Baseline: the mean points per (cards_dealt, bid) cell of the train split.
    cd = frame["cards_dealt"].to_numpy()
    bd = frame["bid"].to_numpy()
    cells = pl.DataFrame({"c": cd[tr], "b": bd[tr], "y": y[tr]}).group_by("c", "b").agg(
        pl.col("y").mean().alias("m")
    )
    look = {(int(c), int(b)): float(m) for c, b, m in cells.rows()}
    gm = float(y[tr].mean())
    base_pred = np.array([look.get((int(c), int(b)), gm) for c, b in zip(cd[te], bd[te])])
    baseline_mse = mse(base_pred, y[te])

    trees = [_tree_arrays(it[0]) for it in est._predictors]
    model = {
        "model_version": 2,
        "kind": "gbm-q",
        "features_version": FEATURES_V2_VERSION,
        "feature_names": list(FEATURE_NAMES_V2),
        "bid_feature_names": list(BID_FEATURE_NAMES),
        "base_score": float(np.ravel(est._baseline_prediction)[0]),
        "trees": trees,
        "trained_on": {
            "runs": list(runs),
            "rows": frame.height,
            "seed": seed,
            "sklearn": sklearn.__version__,
            "numpy": np.__version__,
        },
        "metrics": {
            "validation_mse": val_mse,
            "test_mse": test_mse,
            "cell_mean_test_mse": baseline_mse,
        },
    }
    text = dump_json(model)
    size = len(text.encode())
    out.mkdir(parents=True, exist_ok=True)
    (out / Q_METRICS_FILE).write_text(
        json.dumps(
            {
                "rows": {"train": int(tr.sum()), "validation": int(va.sum()), "test": int(te.sum())},
                "params": {
                    "max_iter": max_iter, "max_leaf_nodes": max_leaf_nodes,
                    "learning_rate": learning_rate, "min_samples_leaf": min_samples_leaf,
                },  # fmt: skip
                **model["metrics"],
                "json_bytes": size,
            },
            indent=1,
        )
        + "\n"
    )
    if size > MAX_JSON_BYTES and not smoke:
        raise BidModelError(f"model JSON is {size} bytes (limit {MAX_JSON_BYTES})")
    if test_mse >= baseline_mse and not smoke:
        raise BidModelError(f"test MSE {test_mse:.3f} is not below the cell mean {baseline_mse:.3f}")
    (out / Q_MODEL_FILE).write_text(text)

    # Self-check + fixture rows: the plain walker must reproduce sklearn.
    idx = np.flatnonzero(te)[:300]
    ref = est.predict(x[idx])
    worst = max(abs(walk_q(model, x[i]) - r) for i, r in zip(idx, ref))
    if worst > 1e-7:
        raise BidModelError(f"exported trees differ from scikit-learn by {worst:g}")
    return QTrainResult(
        iterations=len(trees),
        max_leaf_nodes=max_leaf_nodes,
        validation_mse=val_mse,
        test_mse=test_mse,
        baseline_mse=baseline_mse,
        json_bytes=size,
    )


def export_q(model_path: Path, out: Path, fixture: Path, rows: int = 200) -> None:
    """Copies the model to ``out`` and writes a fixture of ``rows`` situations with predictions."""
    model = json.loads(model_path.read_text())
    out.write_text(dump_json(model))
    rng = np.random.default_rng(7)
    cases = []
    from bid_model.features import FEATURE_NAMES  # noqa: F401

    for _ in range(rows):
        cards = int(rng.integers(1, 18))
        n = int(rng.integers(3, 7))
        deck = [f"{r}{s}" for r in [*map(str, range(2, 11)), "J", "Q", "K", "A"] for s in "SHDC"]
        order = rng.permutation(len(deck))
        hand = [deck[i] for i in order[:cards]]
        trump = None if cards * n >= 52 else deck[int(order[cards * n])]
        dealer = int(rng.integers(0, n))
        seat = int(rng.integers(0, n))
        pos = (seat - dealer - 1) % n
        bids: list[int | None] = [None] * n
        for k in range(pos):
            bids[(dealer + 1 + k) % n] = int(rng.integers(0, cards + 1))
        x = bid_features_v2(BidInput(n, cards, dealer, seat, trump, hand, bids))
        bid = int(rng.integers(0, cards + 1))
        full = [*x, *bid_candidate_features(x, bid)]
        cases.append(
            {
                "input": {
                    "n_players": n, "cards_dealt": cards, "dealer": dealer, "seat": seat,
                    "trump_card": trump, "your_hand": hand, "bids_so_far": bids,
                },  # fmt: skip
                "bid": bid,
                "features": x,
                "prediction": walk_q(model, full),
            }
        )
    fixture.write_text(json.dumps({"features_version": FEATURES_V2_VERSION, "cases": cases}) + "\n")
