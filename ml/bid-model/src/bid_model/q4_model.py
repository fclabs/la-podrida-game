"""Q4 model (``tree-bid-v4``): extract and train (two boosted heads), spec 18.

Head T predicts the tricks the seat takes (squared error), head M the probability
that the tricks equal the bid (binary log loss; the file stores the raw log-odds sum).
The strategy scores a bid as ``T + 10 * clamp(sigmoid(M), 0, 1)``. ``export_q4``
(Iteration 7) writes the bundled model and the prediction fixture and checks the
written file against the fitted scikit-learn estimators saved by ``train_q4``.

Training casts every feature to float32 before fitting, so a threshold that is the
largest float32 below the scikit-learn threshold gives, with
``Math.fround(x) <= threshold`` in TypeScript, exactly the comparison scikit-learn made.
"""

from __future__ import annotations

import itertools
import json
from collections.abc import Callable, Sequence
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Final

import joblib
import numpy as np
import polars as pl
from sklearn.ensemble import (
    HistGradientBoostingClassifier,
    HistGradientBoostingRegressor,
)

from bid_model.export import TRAIN_FAILED_FILE
from bid_model.export import dump_model as dump_json
from bid_model.features import BidInput
from bid_model.features_v3 import (
    FEATURE_NAMES_V3,
    FEATURES_V3_VERSION,
    bid_candidate_features_v3,
    bid_features_v3,
)
from bid_model.io import (
    Q_DECISION_COLUMNS,
    BidModelError,
    iter_bid_shards,
    load_run,
    verify_run,
)
from bid_model.q_model import INPUT_NAMES as V2_INPUT_NAMES
from bid_model.q_model import QExtractSummary, _split, _tree_arrays, walk_q

__all__ = [
    "GRID_FULL",
    "GRID_SMALL",
    "Grid",
    "HeadFit",
    "Q4TrainResult",
    "export_q4",
    "extract_q4",
    "select_pair",
    "train_q4",
]

Q4_MODEL_FILE: Final[str] = "q4-model.json"
Q4_METRICS_FILE: Final[str] = "q4-metrics.json"
Q4_ESTIMATORS_FILE: Final[str] = "q4-estimators.joblib"
KEYS: Final[tuple[str, ...]] = ("game_id", "hand_index", "seat")
TARGETS: Final[tuple[str, ...]] = ("hand_tricks_won", "hand_points", "made")
MAX_MODEL_BYTES: Final[int] = 2_000_000
SCORE_BONUS: Final[float] = 10.0
DEFAULT_V3_MODEL: Final[Path] = (
    Path(__file__).resolve().parents[4] / "src" / "players" / "models" / "bid-q-v3.json"
)
RELIABLE_DECILE_ROWS: Final[int] = 1_000
SELF_CHECK_TOLERANCE: Final[float] = 1e-9


# --------------------------------------------------------------------------- extract
def extract_q4(
    run_ids: Sequence[str],
    datasets: Path,
    out: Path,
    fraction: float = 0.4,
    seed: int = 1,
) -> QExtractSummary:
    """Writes ``out/*.parquet``: key columns, the 49 model inputs and the row targets.

    Every kept row is a bid row whose ``play_mode`` is ``to-bid`` or null (model
    strategies record null; ``natural`` baseline rows are dropped), so each is the
    bid the seat played; the targets are ``hand_tricks_won``, ``hand_points`` and
    ``made`` (tricks equal the bid). No ``hidden_*`` column is read
    (BR-1803): ``Q_DECISION_COLUMNS`` is an allow-list.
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
    width = len(FEATURE_NAMES_V3)
    for run_index, run in enumerate(runs):
        for shard, rows in iter_bid_shards(run, Q_DECISION_COLUMNS):
            # Bid rows only; play_mode is null for model strategies such as
            # tree-bid-v3-explore, so only the baseline `natural` mode is dropped.
            rows = rows.filter(
                (pl.col("decision_type") == "bid")
                & (pl.col("play_mode").is_null() | (pl.col("play_mode") == "to-bid"))
            )
            candidates += rows.height
            rng = np.random.default_rng([seed, run_index, shard])
            rows = rows.filter(pl.Series(rng.random(rows.height) < fraction))
            if rows.height == 0:
                continue
            matrix = np.empty((rows.height, width), dtype=np.float64)
            cols = rows.select(
                "cards_dealt", "dealer", "seat", "trump_card", "your_hand",
                "bids_so_far", "hand_bid",
            ).rows()  # fmt: skip
            for i, (cards, dealer, seat, trump, hand, bids, bid) in enumerate(cols):
                x = bid_features_v3(
                    BidInput(len(bids), cards, dealer, seat, trump, hand, bids)
                )
                matrix[i] = [*x, *bid_candidate_features_v3(x, bid)]
            frame = pl.DataFrame(
                [rows[k] for k in KEYS]
                + [pl.Series(n, matrix[:, j]) for j, n in enumerate(FEATURE_NAMES_V3)]
                + [
                    rows["hand_tricks_won"],
                    rows["hand_points"],
                    (rows["hand_tricks_won"] == rows["hand_bid"])
                    .cast(pl.Int64)
                    .alias("made"),
                ]
            )
            frame.write_parquet(out / f"{run.run_id}-{shard:05d}.parquet")
            kept += frame.height
    return QExtractSummary(rows=kept, candidates=candidates)


# --------------------------------------------------------------------------- grid
@dataclass(frozen=True, slots=True)
class Grid:
    max_iters: tuple[int, ...]
    leaf_nodes: tuple[int, ...]
    learning_rates: tuple[float, ...]
    min_samples_leaf: int

    def cells(self) -> list[tuple[int, int, float]]:
        return list(
            itertools.product(self.max_iters, self.leaf_nodes, self.learning_rates)
        )


GRID_FULL: Final[Grid] = Grid((400, 800), (31, 63, 127), (0.05, 0.08), 200)
GRID_SMALL: Final[Grid] = Grid((5, 10), (4, 8), (0.1, 0.3), 20)  # tests only


@dataclass(frozen=True, slots=True)
class HeadFit:
    """One fitted grid cell of a head: params, validation loss, exported trees."""

    params: tuple[int, int, float]
    val_loss: float
    head: dict[str, Any]  # {"base_score": float, "trees": [...]}
    test_raw: np.ndarray = field(repr=False, compare=False)
    estimator: Any = field(default=None, repr=False, compare=False)

    @property
    def size(self) -> int:
        return len(_compact(self.head).encode())


@dataclass(frozen=True, slots=True)
class PairResult:
    t: int  # index into the head-T cells
    m: int
    score: float
    total_bytes: int
    fits: bool


def _compact(obj: Any) -> str:
    return json.dumps(obj, separators=(",", ":"), allow_nan=False)


def select_pair(
    t_fits: Sequence[HeadFit],
    m_fits: Sequence[HeadFit],
    fixed_bytes: int,
    max_bytes: int,
) -> tuple[list[PairResult], PairResult | None]:
    """Every (T, M) pair with score and file size, and the winner among those that fit.

    score = head-T validation MSE + head-M validation log loss; ties go to the smaller
    file, then to the earlier cell (T index, then M index).
    """
    pairs: list[PairResult] = []
    for ti, t in enumerate(t_fits):
        for mi, m in enumerate(m_fits):
            total = fixed_bytes + t.size + m.size
            pairs.append(
                PairResult(ti, mi, t.val_loss + m.val_loss, total, total <= max_bytes)
            )
    fitting = [p for p in pairs if p.fits]
    if not fitting:
        return pairs, None
    return pairs, min(fitting, key=lambda p: (p.score, p.total_bytes, p.t, p.m))


# --------------------------------------------------------------------------- helpers
def _f32(x: np.ndarray) -> np.ndarray:
    return x.astype(np.float32).astype(np.float64)


def _floor32(t: float) -> float:
    """The largest float32 value <= t, as a float."""
    t32 = np.float32(t)
    if float(t32) > t:
        t32 = np.nextafter(t32, np.float32(-np.inf))
    return float(t32)


def _head_dict(est: Any) -> dict[str, Any]:
    trees = []
    for it in est._predictors:
        arrays = _tree_arrays(it[0])
        arrays["threshold"] = [_floor32(t) for t in arrays["threshold"]]
        trees.append(arrays)
    return {"base_score": float(np.ravel(est._baseline_prediction)[0]), "trees": trees}


def _sigmoid(z: np.ndarray) -> np.ndarray:
    e = np.exp(-np.abs(z))
    return np.where(z >= 0, 1.0 / (1.0 + e), e / (1.0 + e))


def _mse(pred: np.ndarray, target: np.ndarray) -> float:
    return float(np.mean((pred - target) ** 2))


def _log_loss(raw: np.ndarray, made: np.ndarray) -> float:
    p = np.clip(_sigmoid(raw), 1e-15, 1 - 1e-15)
    return float(-np.mean(made * np.log(p) + (1 - made) * np.log(1 - p)))


def _points(tricks: np.ndarray, made_raw: np.ndarray) -> np.ndarray:
    return tricks + SCORE_BONUS * np.clip(_sigmoid(made_raw), 0.0, 1.0)


def _walk_many(model: dict[str, Any], x: np.ndarray) -> np.ndarray:
    """Vectorized float64 walk of a model dict (same result as ``walk_q`` per row)."""
    total = np.full(x.shape[0], float(model["base_score"]))
    rows = np.arange(x.shape[0])
    for t in model["trees"]:
        feat = np.asarray(t["feature"])
        thr = np.asarray(t["threshold"])
        left = np.asarray(t["left"])
        right = np.asarray(t["right"])
        value = np.asarray(t["value"])
        node = np.zeros(x.shape[0], dtype=np.int64)
        active = feat[node] != -2
        while active.any():
            idx = rows[active]
            n = node[idx]
            go_left = x[idx, feat[n]] <= thr[n]
            node[idx] = np.where(go_left, left[n], right[n])
            active = feat[node] != -2
        total += value[node]
    return total


def calibration(
    pred: np.ndarray, observed: np.ndarray
) -> list[tuple[float, float, int, float]]:
    """Deciles of predicted probability: (predicted mean, observed rate, rows, gap)."""
    order = np.argsort(pred, kind="stable")
    table = []
    for chunk in np.array_split(order, 10):
        p, o = float(pred[chunk].mean()), float(observed[chunk].mean())
        table.append((p, o, int(chunk.size), abs(p - o)))
    return table


def _regressor(params: tuple[int, int, float], grid: Grid, seed: int) -> Any:
    iters, leaves, lr = params
    return HistGradientBoostingRegressor(
        loss="squared_error", max_iter=iters, max_leaf_nodes=leaves,
        learning_rate=lr, min_samples_leaf=grid.min_samples_leaf,
        l2_regularization=1.0, early_stopping=False, random_state=seed,
    )  # fmt: skip


def _classifier(params: tuple[int, int, float], grid: Grid, seed: int) -> Any:
    iters, leaves, lr = params
    return HistGradientBoostingClassifier(
        loss="log_loss", max_iter=iters, max_leaf_nodes=leaves,
        learning_rate=lr, min_samples_leaf=grid.min_samples_leaf,
        l2_regularization=1.0, early_stopping=False, random_state=seed,
    )  # fmt: skip


@dataclass(frozen=True, slots=True)
class Q4TrainResult:
    t_params: tuple[int, int, float]
    m_params: tuple[int, int, float]
    json_bytes: int
    test_mse_v4: float
    test_mse_v3: float
    made_log_loss: float
    calibration: list[tuple[float, float, int, float]]
    pairs: list[PairResult]
    variants: dict[str, float]


def _clear(out: Path) -> None:
    for name in (Q4_MODEL_FILE, Q4_METRICS_FILE, Q4_ESTIMATORS_FILE, TRAIN_FAILED_FILE):
        (out / name).unlink(missing_ok=True)


def _fail(out: Path, message: str) -> BidModelError:
    (out / TRAIN_FAILED_FILE).write_text(message + "\n", encoding="utf-8")
    return BidModelError(message)


# --------------------------------------------------------------------------- train
def train_q4(  # noqa: PLR0913
    features_dir: Path,
    out: Path,
    runs: Sequence[str],
    seed: int = 1,
    play_policy: str = "plan-play-v1",
    grid: Grid = GRID_FULL,
    max_bytes: int = MAX_MODEL_BYTES,
    report_variants: bool = False,
    v3_model: dict[str, Any] | Path = DEFAULT_V3_MODEL,
    candidate_override: Callable[[np.ndarray], np.ndarray] | None = None,
    echo: Callable[[str], None] = print,
) -> Q4TrainResult:
    """Fits both heads over the grid, picks a pair, applies the offline gate (FR-1805).

    ``candidate_override`` (tests) replaces the candidate's predicted points on the
    test rows, given the float64 feature matrix. Writes ``q4-model.json`` only on
    success, and ``train-failed.txt`` when no pair fits or the gate fails.
    """
    files = sorted(features_dir.glob("*.parquet"))
    if not files:
        raise BidModelError(f"no *.parquet files under {features_dir}")
    out.mkdir(parents=True, exist_ok=True)
    _clear(out)
    frame = pl.concat([pl.read_parquet(f) for f in files])
    bucket = _split(frame["game_id"].to_list())
    x_orig = frame.select(FEATURE_NAMES_V3).to_numpy()
    x = _f32(x_orig)
    tricks = frame["hand_tricks_won"].to_numpy().astype(np.float64)
    points = frame["hand_points"].to_numpy().astype(np.float64)
    made = frame["made"].to_numpy().astype(np.float64)
    tr, va, te = bucket < 80, (bucket >= 80) & (bucket < 90), bucket >= 90
    if not (tr.any() and va.any() and te.sum() >= 10):
        raise BidModelError("a split has no rows")
    if len(np.unique(made[tr])) < 2:
        raise BidModelError("made has a single class in the train split")

    cells = grid.cells()
    t_fits: list[HeadFit] = []
    m_fits: list[HeadFit] = []
    for cell in cells:
        reg = _regressor(cell, grid, seed).fit(x[tr], tricks[tr])
        t_fits.append(
            HeadFit(
                cell,
                _mse(reg.predict(x[va]), tricks[va]),
                _head_dict(reg),
                reg.predict(x[te]),
                reg,
            )
        )
        clf = _classifier(cell, grid, seed).fit(x[tr], made[tr].astype(np.int64))
        m_fits.append(
            HeadFit(
                cell,
                _log_loss(clf.decision_function(x[va]), made[va]),
                _head_dict(clf),
                clf.decision_function(x[te]),
                clf,
            )
        )

    skeleton = {
        "schema": "bid-q4",
        "features_version": FEATURES_V3_VERSION,
        "play_policy": play_policy,
        "trained_on": list(runs),
        "heads": {"tricks": 0, "made": 0},
        "feature_names": list(FEATURE_NAMES_V3),
    }
    fixed_bytes = len(dump_json(skeleton).encode()) - 2  # the two "0" placeholders
    pairs, best = select_pair(t_fits, m_fits, fixed_bytes, max_bytes)
    echo(
        f"q4-train: {len(t_fits)} fits per head; {sum(p.fits for p in pairs)} of "
        f"{len(pairs)} pairs fit {max_bytes} bytes"
    )
    if best is None:
        smallest = min(p.total_bytes for p in pairs)
        raise _fail(
            out,
            f"no (T, M) pair fits {max_bytes} bytes (smallest is {smallest} bytes)",
        )
    t_fit, m_fit = t_fits[best.t], m_fits[best.m]
    echo(
        f"q4-train: selected T {t_fit.params} M {m_fit.params} score {best.score:.6f} "
        f"({best.total_bytes} bytes)"
    )

    # Offline gate on the test split (rows of the played bid).
    realized = points[te]
    cand = _points(t_fit.test_raw, m_fit.test_raw)
    if candidate_override is not None:
        cand = candidate_override(x_orig[te])
    mse_v4 = _mse(cand, realized)
    model3 = (
        v3_model
        if isinstance(v3_model, dict)
        else json.loads(v3_model.read_text(encoding="utf-8"))
    )
    v2_cols = [FEATURE_NAMES_V3.index(n) for n in V2_INPUT_NAMES]
    v3_pred = _walk_many(model3, x_orig[te][:, v2_cols])
    mse_v3 = _mse(v3_pred, realized)
    made_test = made[te]
    loss_m = _log_loss(m_fit.test_raw, made_test)
    table = calibration(_sigmoid(m_fit.test_raw), made_test)
    echo(f"gate (a) test MSE of T + 10 x M (v4) on {te.sum()} rows: {mse_v4:.6f}")
    echo(f"gate (b) test MSE of tree-bid-v3 on the same rows: {mse_v3:.6f}")
    echo(f"gate (c) head-M test log loss: {loss_m:.6f}; calibration by decile:")
    for i, (p, o, n, gap) in enumerate(table, start=1):
        mark = " *" if n >= RELIABLE_DECILE_ROWS else ""
        echo(
            f"  decile {i:2d}  predicted {p:.4f}  observed {o:.4f}  "
            f"rows {n:8d}  gap {gap:.4f}{mark}"
        )
    echo(
        f"  (* = at least {RELIABLE_DECILE_ROWS} rows; target gap <= 0.02, not a gate)"
    )
    variants: dict[str, float] = {}
    if report_variants:
        cols_a = [FEATURE_NAMES_V3.index(n) for n in V2_INPUT_NAMES]
        est_a = _regressor(t_fit.params, grid, seed).fit(x[tr][:, cols_a], points[tr])
        est_b = _regressor(t_fit.params, grid, seed).fit(x[tr], points[tr])
        variants = {
            "A": _mse(est_a.predict(x[te][:, cols_a]), realized),
            "B": _mse(est_b.predict(x[te]), realized),
            "C": mse_v4,
        }
        echo(
            "variant A (v3 recipe, one head on points, v2 features) test MSE: "
            f"{variants['A']:.6f}"
        )
        echo(f"variant B (A with the v3 features) test MSE: {variants['B']:.6f}")
        echo(
            "variant C (two heads, v3 features; the candidate) test MSE: "
            f"{variants['C']:.6f}"
        )
    metrics = {
        "rows": {
            "train": int(tr.sum()),
            "validation": int(va.sum()),
            "test": int(te.sum()),
        },
        "t_params": list(t_fit.params),
        "m_params": list(m_fit.params),
        "test_mse_v4": mse_v4,
        "test_mse_v3": mse_v3,
        "made_log_loss": loss_m,
        "json_bytes": best.total_bytes,
        "variants": variants,
    }  # fmt: skip
    (out / Q4_METRICS_FILE).write_text(json.dumps(metrics, indent=1) + "\n")
    if not mse_v4 < mse_v3:
        raise _fail(
            out,
            f"offline gate failed: v4 test MSE {mse_v4:.6f} is not below "
            f"tree-bid-v3 {mse_v3:.6f}",
        )

    model = {**skeleton, "heads": {"tricks": t_fit.head, "made": m_fit.head}}
    text = dump_json(model)
    if len(text.encode()) != best.total_bytes:
        raise _fail(out, "internal error: file size differs from the computed size")
    idx = np.flatnonzero(te)[:300]
    for head, fit in (("tricks", t_fit), ("made", m_fit)):
        ref = fit.test_raw[: len(idx)]
        worst = max(
            abs(walk_q(model["heads"][head], x[i].tolist()) - r)
            for i, r in zip(idx, ref, strict=True)
        )
        if worst > SELF_CHECK_TOLERANCE:
            raise _fail(
                out, f"exported {head} trees differ from scikit-learn by {worst:g}"
            )
    (out / Q4_MODEL_FILE).write_text(text)
    # The fitted estimators, for the scikit-learn reference check of ``export_q4``.
    joblib.dump(
        {
            "tricks": t_fit.estimator,
            "made": m_fit.estimator,
            "t_params": t_fit.params,
            "m_params": m_fit.params,
        },
        out / Q4_ESTIMATORS_FILE,
    )
    echo(f"q4-train: wrote {out / Q4_MODEL_FILE} ({len(text.encode())} bytes)")
    return Q4TrainResult(
        t_fit.params, m_fit.params, best.total_bytes, mse_v4, mse_v3, loss_m,
        table, pairs, variants,
    )  # fmt: skip


# --------------------------------------------------------------------------- export
CHECK_ROWS: Final[int] = 10_000
EXPORT_TOLERANCE: Final[float] = 1e-9
FIXTURE_ROWS: Final[int] = 200
_RANKS: Final[tuple[str, ...]] = (*map(str, range(2, 11)), "J", "Q", "K", "A")
_DECK: Final[tuple[str, ...]] = tuple(f"{r}{s}" for r in _RANKS for s in "SHDC")


def _validate_q4_model(model: dict[str, Any]) -> None:
    """Shape checks of ``q4-model.json`` (the TypeScript parser checks the same)."""
    keys = ["schema", "features_version", "play_policy", "trained_on", "heads"]
    missing = [k for k in (*keys, "feature_names") if k not in model]
    if missing:
        raise BidModelError(f"q4 model is missing {missing}")
    if model["schema"] != "bid-q4" or model["features_version"] != FEATURES_V3_VERSION:
        raise BidModelError("q4 model has the wrong schema or features_version")
    if list(model["feature_names"]) != list(FEATURE_NAMES_V3):
        raise BidModelError("q4 model feature_names differ from the v3 feature names")
    width = len(FEATURE_NAMES_V3)
    for head in ("tricks", "made"):
        ensemble = model["heads"].get(head)
        if not isinstance(ensemble, dict) or "base_score" not in ensemble:
            raise BidModelError(f"q4 model head {head} has no base_score")
        if not ensemble.get("trees"):
            raise BidModelError(f"q4 model head {head} has no trees")
        for tree in ensemble["trees"]:
            size = len(tree["feature"])
            if any(
                len(tree[k]) != size for k in ("threshold", "left", "right", "value")
            ):
                raise BidModelError(f"q4 model head {head}: ragged tree arrays")
            if any(f != -2 and not 0 <= f < width for f in tree["feature"]):
                raise BidModelError(f"q4 model head {head}: feature index out of range")


def _legal_bids(
    cards: int, dealer: int, seat: int, bids: Sequence[int | None]
) -> list[int]:
    """Bids 0..cards; the dealer may not make the bids sum to ``cards``."""
    forbidden = cards - sum(b for b in bids if b is not None) if seat == dealer else -1
    return [b for b in range(cards + 1) if b != forbidden]


def _fixture_cases(tricks_est: Any, made_est: Any, rows: int) -> list[dict[str, Any]]:
    """``rows`` seeded situations with scikit-learn's predictions for both heads."""
    rng = np.random.default_rng(7)
    cases: list[dict[str, Any]] = []
    for _ in range(rows):
        cards = int(rng.integers(1, 18))
        n = int(rng.integers(3, 7))
        order = rng.permutation(len(_DECK))
        hand = [_DECK[i] for i in order[:cards]]
        trump = None if cards * n >= len(_DECK) else _DECK[int(order[cards * n])]
        dealer = int(rng.integers(0, n))
        seat = int(rng.integers(0, n))
        pos = (seat - dealer - 1) % n
        bids: list[int | None] = [None] * n
        for k in range(pos):
            bids[(dealer + 1 + k) % n] = int(rng.integers(0, cards + 1))
        x = bid_features_v3(BidInput(n, cards, dealer, seat, trump, hand, bids))
        legal = _legal_bids(cards, dealer, seat, bids)
        matrix = _f32(np.array([[*x, *bid_candidate_features_v3(x, b)] for b in legal]))
        t_pred = tricks_est.predict(matrix)
        m_raw = made_est.decision_function(matrix)
        scores = t_pred + SCORE_BONUS * np.clip(_sigmoid(m_raw), 0.0, 1.0)
        best = 0
        for i in range(1, len(legal)):
            if scores[i] > scores[best]:  # strict: ties keep the lower bid
                best = i
        cases.append(
            {
                "input": {
                    "n_players": n,
                    "cards_dealt": cards,
                    "dealer": dealer,
                    "seat": seat,
                    "trump_card": trump,
                    "your_hand": hand,
                    "bids_so_far": bids,
                },
                "legal_bids": legal,
                "tricks": [float(v) for v in t_pred],
                "made_raw": [float(v) for v in m_raw],
                "scores": [float(v) for v in scores],
                "chosen": legal[best],
            }
        )
    return cases


def export_q4(  # noqa: PLR0913
    model_path: Path,
    features_dir: Path,
    out: Path,
    fixture: Path,
    rows: int = FIXTURE_ROWS,
    check_rows: int = CHECK_ROWS,
    echo: Callable[[str], None] = print,
) -> int:
    """Writes the bundled model and the fixture, then checks them against scikit-learn.

    The estimators come from ``q4-estimators.joblib`` next to ``model_path`` (saved by
    ``train_q4``; nothing is refitted). The written ``out`` is reloaded and walked in
    Python over up to ``check_rows`` float32-cast rows of the test split read from
    ``features_dir``: head T against ``predict`` and head M against
    ``decision_function`` (raw log-odds), within 1e-9. On a mismatch both outputs are
    deleted and ``BidModelError`` is raised. Returns the number of rows checked.
    """
    if not model_path.is_file():
        raise BidModelError(f"model file {model_path} not found")
    estimators_path = model_path.parent / Q4_ESTIMATORS_FILE
    if not estimators_path.is_file():
        raise BidModelError(
            f"{estimators_path} not found: run q4-train first (it saves the estimators)"
        )
    model = json.loads(model_path.read_text(encoding="utf-8"))
    _validate_q4_model(model)
    saved = joblib.load(estimators_path)
    files = sorted(features_dir.glob("*.parquet"))
    if not files:
        raise BidModelError(f"no *.parquet files under {features_dir}")
    frame = pl.concat([pl.read_parquet(f) for f in files])
    test = _split(frame["game_id"].to_list()) >= 90
    x = _f32(frame.select(FEATURE_NAMES_V3).to_numpy()[test][:check_rows])
    if x.shape[0] == 0:
        raise BidModelError("the test split has no rows")
    ref = {
        "tricks": saved["tricks"].predict(x),
        "made": saved["made"].decision_function(x),
    }
    cases = _fixture_cases(saved["tricks"], saved["made"], rows)

    out.parent.mkdir(parents=True, exist_ok=True)
    fixture.parent.mkdir(parents=True, exist_ok=True)
    try:
        out.write_text(dump_json(model), encoding="utf-8")
        fixture.write_text(
            json.dumps(
                {"features_version": FEATURES_V3_VERSION, "cases": cases},
                separators=(",", ":"),
                allow_nan=False,
            )
            + "\n",
            encoding="utf-8",
        )
        reloaded = json.loads(out.read_text(encoding="utf-8"))
        for head in ("tricks", "made"):
            got = _walk_many(reloaded["heads"][head], x)
            worst = float(np.max(np.abs(got - ref[head])))
            echo(f"q4-export: head {head} max |walker - scikit-learn| {worst:.3g}")
            if not worst <= EXPORT_TOLERANCE:
                raise BidModelError(
                    f"reloaded {head} head differs from scikit-learn by {worst:g}"
                )
        for case in cases:
            matrix = _f32(
                np.array(
                    [
                        [*x44, *bid_candidate_features_v3(x44, b)]
                        for x44 in [bid_features_v3(BidInput(**case["input"]))]
                        for b in case["legal_bids"]
                    ]
                )
            )
            for head, key in (("tricks", "tricks"), ("made", "made_raw")):
                diff = np.abs(_walk_many(reloaded["heads"][head], matrix) - case[key])
                if not float(diff.max()) <= EXPORT_TOLERANCE:
                    raise BidModelError(f"fixture {head} values differ from the walker")
    except BaseException:
        out.unlink(missing_ok=True)
        fixture.unlink(missing_ok=True)
        raise
    echo(f"q4-export: wrote {out} and {fixture}; checked {x.shape[0]} rows OK")
    return int(x.shape[0])
