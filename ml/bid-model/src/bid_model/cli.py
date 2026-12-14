"""Command line of ``bid-model`` (spec 7.7). Exit codes: 0 success, 1 any failure."""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import NoReturn

from bid_model.export import DEFAULT_FIXTURE, export_model
from bid_model.extract import DEFAULT_MAX_ROWS, extract
from bid_model.io import BidModelError
from bid_model.play_export import export_play
from bid_model.play_extract import extract_plays
from bid_model.play_model import train_play
from bid_model.q4_model import (
    DEFAULT_V3_MODEL,
    FIXTURE_ROWS,
    GRID_FULL,
    GRID_SMALL,
    MAX_MODEL_BYTES,
    export_q4,
    extract_q4,
    train_q4,
)
from bid_model.q_model import export_q, extract_q, train_q
from bid_model.train import train

__all__ = ["DEFAULT_DATASETS", "build_parser", "main"]

# <repo>/.data/datasets, wherever the command is run from.
DEFAULT_DATASETS = Path(__file__).resolve().parents[4] / ".data" / "datasets"


class _Parser(argparse.ArgumentParser):
    def error(self, message: str) -> NoReturn:
        self.exit(1, f"bid-model: {message}\n")


def build_parser() -> argparse.ArgumentParser:
    parser = _Parser(prog="bid-model")
    commands = parser.add_subparsers(
        dest="command", required=True, parser_class=_Parser
    )
    ext = commands.add_parser("extract", help="extract features from generator runs")
    ext.add_argument("--run-id", action="append", required=True, dest="run_ids")
    ext.add_argument("--datasets", type=Path, default=DEFAULT_DATASETS)
    ext.add_argument("--out", type=Path, required=True)
    ext.add_argument("--max-rows", type=int, default=DEFAULT_MAX_ROWS)
    ext.add_argument("--seed", type=int, default=1)
    trn = commands.add_parser("train", help="train, calibrate and evaluate the tree")
    trn.add_argument("--features", type=Path, required=True)
    trn.add_argument("--out", type=Path, required=True)
    trn.add_argument("--seed", type=int, default=1)
    trn.add_argument("--run-id", action="append", default=[], dest="run_ids")
    trn.add_argument("--smoke", action="store_true")
    exp = commands.add_parser("export", help="write the JSON model and its fixture")
    exp.add_argument("--model", type=Path, required=True)
    exp.add_argument("--out", type=Path, required=True)
    exp.add_argument("--fixture", type=Path, default=DEFAULT_FIXTURE)
    exp.add_argument("--smoke", action="store_true")
    qx = commands.add_parser("q-extract", help="Q model: extract features")
    qx.add_argument("--run-id", action="append", required=True, dest="run_ids")
    qx.add_argument("--datasets", type=Path, default=DEFAULT_DATASETS)
    qx.add_argument("--out", type=Path, required=True)
    qx.add_argument("--fraction", type=float, default=0.4)
    qx.add_argument("--seed", type=int, default=1)
    qt = commands.add_parser("q-train", help="Q model: train gradient-boosted trees")
    qt.add_argument("--features", type=Path, required=True)
    qt.add_argument("--out", type=Path, required=True)
    qt.add_argument("--seed", type=int, default=1)
    qt.add_argument("--run-id", action="append", default=[], dest="run_ids")
    qt.add_argument("--max-iter", type=int, default=400)
    qt.add_argument("--max-leaf-nodes", type=int, default=31)
    qt.add_argument("--learning-rate", type=float, default=0.08)
    qt.add_argument("--min-samples-leaf", type=int, default=200)
    qt.add_argument("--smoke", action="store_true")
    qe = commands.add_parser("q-export", help="Q model: write the JSON and fixture")
    qe.add_argument("--model", type=Path, required=True)
    qe.add_argument("--out", type=Path, required=True)
    qe.add_argument("--fixture", type=Path, required=True)
    q4x = commands.add_parser("q4-extract", help="Q4 model: extract v3 features")
    q4x.add_argument("--run-id", action="append", required=True, dest="run_ids")
    q4x.add_argument("--datasets", type=Path, default=DEFAULT_DATASETS)
    q4x.add_argument("--out", type=Path, required=True)
    q4x.add_argument("--fraction", type=float, default=0.4)
    q4x.add_argument("--seed", type=int, default=1)
    q4t = commands.add_parser("q4-train", help="Q4 model: two heads, joint grid, gate")
    q4t.add_argument("--features", type=Path, required=True)
    q4t.add_argument("--out", type=Path, required=True)
    q4t.add_argument("--run-id", action="append", required=True, dest="run_ids")
    q4t.add_argument("--seed", type=int, default=1)
    q4t.add_argument("--play-policy", default="plan-play-v1")
    q4t.add_argument("--report-variants", action="store_true")
    q4t.add_argument("--max-bytes", type=int, default=MAX_MODEL_BYTES)
    q4t.add_argument("--v3-model", type=Path, default=DEFAULT_V3_MODEL)
    q4t.add_argument(
        "--grid-small",
        action="store_true",
        help="tiny grid for tests (not for real runs)",
    )
    q4e = commands.add_parser(
        "q4-export", help="Q4 model: bundled JSON and fixture, checked vs scikit-learn"
    )
    q4e.add_argument("--model", type=Path, required=True)
    q4e.add_argument("--features", type=Path, required=True)
    q4e.add_argument("--out", type=Path, required=True)
    q4e.add_argument("--fixture", type=Path, required=True)
    q4e.add_argument("--rows", type=int, default=FIXTURE_ROWS)
    px = commands.add_parser("play-extract", help="play model: extract play decisions")
    px.add_argument("--run-id", action="append", required=True, dest="run_ids")
    px.add_argument("--datasets", type=Path, default=DEFAULT_DATASETS)
    px.add_argument("--out", type=Path, required=True)
    px.add_argument("--workers", type=int, default=1)
    pt = commands.add_parser("play-train", help="play model: trump, no-trump, single")
    pt.add_argument("--features", type=Path, required=True)
    pt.add_argument("--out", type=Path, required=True)
    pt.add_argument("--run-id", action="append", default=[], dest="run_ids")
    pt.add_argument("--smoke", action="store_true")
    pe = commands.add_parser("play-export", help="play model: tree JSON and fixtures")
    pe.add_argument("--model", type=Path, required=True)
    pe.add_argument("--out-dir", type=Path, required=True)
    pe.add_argument("--fixture", type=Path, default=None)
    pe.add_argument("--features-fixture", type=Path, default=None)
    pe.add_argument("--datasets", type=Path, default=DEFAULT_DATASETS)
    pe.add_argument("--run-id", action="append", default=[], dest="run_ids")
    pe.add_argument("--smoke", action="store_true")
    return parser


_PLAY_FIXTURES = Path(__file__).resolve().parents[4] / "tests" / "fixtures"
DEFAULT_PLAY_FIXTURE = _PLAY_FIXTURES / "play-split-predictions.json"
DEFAULT_PLAY_FEATURES_FIXTURE = _PLAY_FIXTURES / "play-features.json"


def _play_fixture_paths(args: argparse.Namespace) -> tuple[Path, Path]:
    """Fixture paths of ``play-export``: defaults are the committed fixtures, which a
    smoke export must never overwrite, so ``--smoke`` needs both paths explicitly."""
    if args.smoke:
        if args.fixture is None or args.features_fixture is None:
            raise BidModelError(
                "play-export --smoke needs --fixture and --features-fixture "
                "(a smoke export must not overwrite the committed fixtures)"
            )
        for given, default in (
            (args.fixture, DEFAULT_PLAY_FIXTURE),
            (args.features_fixture, DEFAULT_PLAY_FEATURES_FIXTURE),
        ):
            if given.resolve() == default.resolve():
                raise BidModelError(
                    f"play-export --smoke must not write the committed fixture {given}"
                )
    return (
        args.fixture or DEFAULT_PLAY_FIXTURE,
        args.features_fixture or DEFAULT_PLAY_FEATURES_FIXTURE,
    )


def main(argv: Sequence[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    try:
        if args.command == "extract":
            summary = extract(
                args.run_ids, args.datasets, args.out, args.max_rows, args.seed
            )
            dropped = summary.dropped_null_play_mode
            print(f"extract: dropped {dropped} rows with null play_mode")
            print(
                f"extract: natural {summary.natural_rows} rows "
                f"(of {summary.natural_candidates}), "
                f"bidplay {summary.bidplay_rows} rows"
            )
        elif args.command == "train":
            if not args.run_ids and not args.smoke:
                raise BidModelError("train needs --run-id (recorded in the model file)")
            res = train(args.features, args.out, args.seed, args.smoke, args.run_ids)
            print(
                f"train: max_leaf_nodes={res.max_leaf_nodes} "
                f"min_samples_leaf={res.min_samples_leaf} leaves={res.leaves} "
                f"validation_mse={res.validation_mse:.4f} test_mse={res.test_mse:.4f} "
                f"ratio={res.mse_ratio:.3f}"
            )
        elif args.command == "q-extract":
            summary_q = extract_q(
                args.run_ids, args.datasets, args.out, args.fraction, args.seed
            )
            print(f"q-extract: kept {summary_q.rows} of {summary_q.candidates} rows")
        elif args.command == "q-train":
            r = train_q(
                args.features, args.out, args.seed, args.run_ids, args.max_iter,
                args.max_leaf_nodes, args.learning_rate, args.min_samples_leaf, args.smoke,
            )  # fmt: skip
            print(
                f"q-train: trees={r.iterations} leaves<={r.max_leaf_nodes} "
                f"validation_mse={r.validation_mse:.3f} test_mse={r.test_mse:.3f} "
                f"cell_mean_mse={r.baseline_mse:.3f} json_bytes={r.json_bytes}"
            )
        elif args.command == "q-export":
            export_q(args.model, args.out, args.fixture)
            print(f"q-export: wrote {args.out} and {args.fixture}")
        elif args.command == "q4-extract":
            summary_q4 = extract_q4(
                args.run_ids, args.datasets, args.out, args.fraction, args.seed
            )
            print(f"q4-extract: kept {summary_q4.rows} of {summary_q4.candidates} rows")
        elif args.command == "q4-train":
            train_q4(
                args.features,
                args.out,
                args.run_ids,
                args.seed,
                args.play_policy,
                GRID_SMALL if args.grid_small else GRID_FULL,
                args.max_bytes,
                args.report_variants,
                args.v3_model,
            )
        elif args.command == "q4-export":
            export_q4(args.model, args.features, args.out, args.fixture, args.rows)
        elif args.command == "play-extract":
            ps = extract_plays(args.run_ids, args.datasets, args.out, args.workers)
            print(
                f"play-extract: kept {ps.kept} of {ps.seen} play rows "
                f"(forced single-move dropped {ps.forced}); "
                f"trump {ps.kept_trump} of {ps.trump_candidates} candidates, "
                f"no_trump {ps.kept_no_trump}"
            )
            print(
                "play-extract: splits "
                + " ".join(f"{name}={n}" for name, n in ps.kept_by_split)
            )
        elif args.command == "play-train":
            if not args.run_ids and not args.smoke:
                raise BidModelError(
                    "play-train needs --run-id (recorded in report.json)"
                )
            train_play(args.features, args.out, args.run_ids, args.smoke)
        elif args.command == "play-export":
            fixture, features_fixture = _play_fixture_paths(args)
            export_play(
                args.model,
                args.out_dir,
                fixture,
                features_fixture,
                args.datasets,
                args.run_ids,
                args.smoke,
            )
        elif args.command == "export":
            checked = export_model(args.model, args.out, args.fixture, args.smoke)
            print(
                f"export: wrote {args.out} and {args.fixture}; "
                f"self-check {checked} rows OK"
            )
    except BidModelError as exc:
        print(f"bid-model: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
