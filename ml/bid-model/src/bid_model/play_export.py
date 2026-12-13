"""``play-export``: the three play models as tree JSON, with fixtures (spec 20 FR-2022).

Reads the model directory of ``play-train`` (``trump.joblib``, ``notrump.joblib``,
``single.joblib``, ``report.json``) and writes ``play-trump-v1.json``,
``play-notrump-v1.json`` and ``play-single-v1.json`` in the tree layout of
``src/players/models/bid-q-model.ts`` (``base_score`` plus the ``trees`` arrays of the
bid Q exporters; thresholds are the largest float32 not above scikit-learn's, so
``Math.fround(x) <= threshold`` agrees). It also writes two fixtures built from the
same sampled decisions: the feature parity fixture (``PlayInput`` + candidate + vector)
and the prediction fixture (per decision, every model's value of every legal card).

The decisions are sampled from the test-split games of the recorded ``--record plays``
runs (``--run-id``, default: the runs named in ``report.json``). Nothing is written
unless every check passed: the MSE refusal (a model's test MSE must be strictly below
its state-only baseline's), the size limits and the self-check (walking the exported
trees over up to 10,000 float32 rows must equal ``predict`` within 1e-9).
"""

from __future__ import annotations

import json
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Final

import joblib
import numpy as np
import polars as pl

from bid_model.export import dump_model as dump_json
from bid_model.features import fnv1a32
from bid_model.io import BidModelError, load_run, read_play_rows, verify_run
from bid_model.play_extract import split_of
from bid_model.play_features import (
    PLAY_FEATURE_NAMES,
    PLAY_FEATURES_VERSION,
    PlayInput,
    play_features,
)
from bid_model.play_model import (
    MAX_JSON_BYTES,
    MODEL_NAMES,
    REPORT_FILE,
    estimate_json_bytes,
)
from bid_model.q4_model import _head_dict, _walk_many

__all__ = [
    "FEATURE_ROWS_MIN",
    "MODEL_FILES",
    "ExportSummary",
    "export_play",
]

MODEL_FILES: Final[dict[str, str]] = {
    "trump": "play-trump-v1.json",
    "notrump": "play-notrump-v1.json",
    "single": "play-single-v1.json",
}
SELF_CHECK_ROWS: Final[int] = 10_000
SELF_CHECK_TOLERANCE: Final[float] = 1e-9
FEATURE_ROWS_MIN: Final[int] = 10_000  # FR-2010 / FR-2022 (non-smoke)
ROWS_PER_CELL: Final[int] = 1_300  # (player count, regime) cells: 8 x 1,300 > 10,000
PREDICTION_CASES: Final[int] = 300
SAMPLE_MODULUS: Final[int] = 20  # keep 1 test decision in 20 (smoke: all of them)
REQUIRED_PLAYERS: Final[tuple[int, ...]] = (3, 4, 5, 6)
_REGIMES: Final[tuple[str, str]] = ("trump", "no_trump")

Cell = tuple[int, str]  # (player count, regime)


@dataclass(frozen=True, slots=True)
class ExportSummary:
    """What was written: decision and row counts, file sizes, worst self-check gap."""

    decisions: int
    rows: int
    bytes: dict[str, int]
    max_diff: float
    checked_rows: int


def _num(value: float) -> int | float:
    return int(value) if float(value).is_integer() else float(value)


def _input_json(inp: PlayInput) -> dict[str, Any]:
    return {
        "n_players": inp.n_players,
        "cards_dealt": inp.cards_dealt,
        "dealer": inp.dealer,
        "seat": inp.seat,
        "trump_suit": inp.trump_suit,
        "your_hand": list(inp.your_hand),
        "bids_so_far": list(inp.bids_so_far),
        "tricks_won_so_far": list(inp.tricks_won_so_far),
        "current_trick": [{"seat": s, "card": c} for s, c in inp.current_trick],
        "cards_played_this_hand": list(inp.cards_played_this_hand),
        "trick_number": inp.trick_number,
        "legal_cards": list(inp.legal_cards),
    }


def _regime(inp: PlayInput) -> str:
    return "no_trump" if inp.trump_suit is None else "trump"


def _sample_decisions(
    datasets: Path,
    run_ids: Sequence[str],
    modulus: int,
    rows_per_cell: int,
) -> list[PlayInput]:
    """Test-split decisions with >= 2 legal cards, at most ~``rows_per_cell``
    candidate rows per (player count, regime) cell, in run / shard / game order. A
    decision is kept when ``fnv1a32("fx|<game>|<hand>|<step>") % modulus == 0``."""
    runs = [load_run(datasets, r) for r in run_ids]
    for run in runs:
        params = run.manifest.get("params")
        mode = params.get("record") if isinstance(params, dict) else None
        if mode != "plays":
            raise BidModelError(
                f'run "{run.run_id}" was recorded with --record {mode}; '
                "play-export needs --record plays"
            )
        verify_run(run)
    taken: dict[Cell, int] = {}
    chosen: list[PlayInput] = []
    for run in runs:
        for _shard, path, _sha in run.decision_files:
            frame = read_play_rows(path).filter(
                pl.col("legal_move_ids").list.len() >= 2
            )
            tests = [g for g in frame["game_id"].unique() if split_of(g) == "test"]
            for rec in frame.filter(pl.col("game_id").is_in(tests)).rows(named=True):
                inp = PlayInput.from_mapping(rec)
                cell = (inp.n_players, _regime(inp))
                if taken.get(cell, 0) >= rows_per_cell:
                    continue
                key = f"fx|{rec['game_id']}|{rec['hand_index']}|{rec['step']}"
                if fnv1a32(key) % modulus != 0:
                    continue
                chosen.append(inp)
                taken[cell] = taken.get(cell, 0) + len(inp.legal_cards)
            # a run holds one player count (the recipe of spec 20 section 7.4)
            players = {n for n, _ in taken}
            if all(
                taken.get((n, r), 0) >= rows_per_cell for n in players for r in _REGIMES
            ):
                break  # this run has filled every cell it can fill
    return chosen


def _check_coverage(decisions: Sequence[PlayInput], rows: int) -> None:
    cells = {(d.n_players, _regime(d)) for d in decisions}
    missing = [
        f"{n}p/{r}" for n in REQUIRED_PLAYERS for r in _REGIMES if (n, r) not in cells
    ]
    if missing:
        raise BidModelError(
            "the sampled decisions do not cover every player count and both regimes "
            f"(missing {', '.join(missing)})"
        )
    if rows < FEATURE_ROWS_MIN:
        raise BidModelError(
            f"only {rows} fixture rows were sampled; need at least {FEATURE_ROWS_MIN}"
        )


def _model_doc(
    name: str, est: Any, entry: Mapping[str, Any], report: Mapping[str, Any]
) -> dict[str, Any]:
    """The model envelope. The first keys and the tree arrays are exactly those of
    ``estimate_json_bytes`` (``play-train``'s size estimate), followed by provenance."""
    return {
        "model_version": 1,
        "kind": "gbm-play",
        "model": name,
        "features_version": PLAY_FEATURES_VERSION,
        "feature_names": list(PLAY_FEATURE_NAMES),
        **_head_dict(est),
        "trained_on": {
            "runs": list(report["run_ids"]),
            "rows": int(entry["rows"]["train"]),
            "seed": int(report["random_state"]),
            "sklearn": str(report["sklearn"]),
            "numpy": str(report["numpy"]),
        },
        "metrics": {
            "test_mse": float(entry["test_mse"]),
            "baseline_test_mse": float(entry["baseline_test_mse"]),
        },
    }


def _load_report(model_dir: Path) -> dict[str, Any]:
    path = model_dir / REPORT_FILE
    if not path.is_file():
        raise BidModelError(f"{path} not found: run play-train first")
    report = json.loads(path.read_text(encoding="utf-8"))
    if report.get("features_version") != PLAY_FEATURES_VERSION or report.get(
        "feature_names"
    ) != list(PLAY_FEATURE_NAMES):
        raise BidModelError("report.json features differ from the play feature names")
    for name in MODEL_NAMES:
        if name not in report.get("models", {}):
            raise BidModelError(f"report.json has no model {name}")
    return report


def export_play(  # noqa: PLR0913, PLR0915
    model_dir: Path,
    out_dir: Path,
    fixture: Path,
    features_fixture: Path,
    datasets: Path,
    run_ids: Sequence[str] = (),
    smoke: bool = False,
    sample_modulus: int | None = None,
    rows_per_cell: int = ROWS_PER_CELL,
    report_hook: Callable[[dict[str, Any]], None] | None = None,
    doc_hook: Callable[[str, dict[str, Any]], None] | None = None,
    echo: Callable[[str], None] = print,
) -> ExportSummary:
    """Checks, then writes the three model files and the two fixtures.

    Raises ``BidModelError`` (nothing is written) when a model's test MSE is not
    strictly below its baseline's (not in ``smoke``), when the sampled decisions miss a
    player count / regime or give fewer than 10,000 rows (not in ``smoke``), when a file
    would exceed 1,500,000 bytes or its training-time estimate, or when the self-check
    of up to 10,000 rows differs from scikit-learn by more than 1e-9 (always).
    ``report_hook`` and ``doc_hook`` are test hooks: they may alter the loaded report
    (e.g. force an MSE) or an exported model document (e.g. corrupt a tree) before the
    checks.
    """
    report = _load_report(model_dir)
    if report_hook is not None:
        report_hook(report)
    if not smoke:
        for name in MODEL_NAMES:
            entry = report["models"][name]
            if not float(entry["test_mse"]) < float(entry["baseline_test_mse"]):
                raise BidModelError(
                    f"model {name}: test MSE {entry['test_mse']} is not below its "
                    f"state-only baseline {entry['baseline_test_mse']}"
                )
    runs = list(run_ids) or [str(r) for r in report["run_ids"]]
    if not runs:
        raise BidModelError("no runs to sample decisions from: pass --run-id")
    estimators = {}
    for name in MODEL_NAMES:
        path = model_dir / str(report["models"][name]["file"])
        if not path.is_file():
            raise BidModelError(f"{path} not found")
        estimators[name] = joblib.load(path)

    modulus = sample_modulus or (1 if smoke else SAMPLE_MODULUS)
    decisions = _sample_decisions(datasets, runs, modulus, rows_per_cell)
    vectors = [[play_features(d, card) for card in d.legal_cards] for d in decisions]
    rows = sum(len(v) for v in vectors)
    if rows == 0:
        raise BidModelError("no decisions were sampled from the test split")
    if not smoke:
        _check_coverage(decisions, rows)
    matrix = np.array([v for per in vectors for v in per], dtype=np.float64)
    x32 = matrix.astype(np.float32)
    x = x32.astype(np.float64)
    pick = (
        np.arange(rows)
        if rows <= SELF_CHECK_ROWS
        else np.unique(np.linspace(0, rows - 1, SELF_CHECK_ROWS).astype(np.int64))
    )

    texts: dict[str, str] = {}
    predictions: dict[str, np.ndarray] = {}
    worst = 0.0
    for name in MODEL_NAMES:
        est = estimators[name]
        doc = _model_doc(name, est, report["models"][name], report)
        if doc_hook is not None:
            doc_hook(name, doc)
        text = dump_json(doc)
        size = len(text.encode())
        estimate = estimate_json_bytes(est, name)
        if size > MAX_JSON_BYTES or size > estimate:
            raise BidModelError(
                f"model {name}: file would be {size} bytes (limit {MAX_JSON_BYTES}, "
                f"training estimate {estimate})"
            )
        reference = est.predict(x32)
        diff = float(
            np.max(np.abs(_walk_many(json.loads(text), x[pick]) - reference[pick]))
        )
        echo(
            f"play-export: {name} {size} bytes; max |walker - scikit-learn| {diff:.3g}"
        )
        if not diff <= SELF_CHECK_TOLERANCE:
            raise BidModelError(
                f"model {name}: exported trees differ from scikit-learn by {diff:g}"
            )
        worst = max(worst, diff)
        texts[name], predictions[name] = text, reference

    names = list(PLAY_FEATURE_NAMES)
    feature_cases: list[dict[str, Any]] = []
    for d, per in zip(decisions, vectors, strict=True):
        cards = [
            {"card": c, "features": [_num(v) for v in vec]}
            for c, vec in zip(d.legal_cards, per, strict=True)
        ]
        feature_cases.append({"input": _input_json(d), "cards": cards})
    starts = np.cumsum([0, *[len(v) for v in vectors]])
    steps = np.unique(
        np.linspace(
            0, len(decisions) - 1, min(PREDICTION_CASES, len(decisions))
        ).astype(np.int64)
    )
    prediction_cases: list[dict[str, Any]] = []
    for i in steps:
        d = decisions[int(i)]
        lo, hi = int(starts[i]), int(starts[i + 1])
        values = {n: [float(v) for v in predictions[n][lo:hi]] for n in MODEL_NAMES}
        own = "no_trump" if d.trump_suit is None else "trump"
        split_model = "notrump" if own == "no_trump" else "trump"
        prediction_cases.append(
            {
                "input": _input_json(d),
                "legal_cards": list(d.legal_cards),
                "regime": own,
                "predictions": values,
                "chosen": {
                    "split": d.legal_cards[int(np.argmax(values[split_model]))],
                    "single": d.legal_cards[int(np.argmax(values["single"]))],
                },
            }
        )

    def compact(obj: Any) -> str:
        return json.dumps(obj, separators=(",", ":"), allow_nan=False) + "\n"

    out_dir.mkdir(parents=True, exist_ok=True)
    fixture.parent.mkdir(parents=True, exist_ok=True)
    features_fixture.parent.mkdir(parents=True, exist_ok=True)
    for name in MODEL_NAMES:
        (out_dir / MODEL_FILES[name]).write_text(texts[name], encoding="utf-8")
    features_fixture.write_text(
        compact(
            {
                "features_version": PLAY_FEATURES_VERSION,
                "feature_names": names,
                "rows": rows,
                "decisions": feature_cases,
            }
        ),
        encoding="utf-8",
    )
    fixture.write_text(
        compact(
            {
                "features_version": PLAY_FEATURES_VERSION,
                "feature_names": names,
                "cases": prediction_cases,
            }
        ),
        encoding="utf-8",
    )
    sizes = {n: len(texts[n].encode()) for n in MODEL_NAMES}
    echo(
        f"play-export: wrote {out_dir}, {features_fixture} ({rows} rows, "
        f"{len(decisions)} decisions) and {fixture} ({len(prediction_cases)} cases); "
        f"checked {len(pick)} rows OK"
    )
    return ExportSummary(len(decisions), rows, sizes, worst, len(pick))
