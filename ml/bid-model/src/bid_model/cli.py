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
    return parser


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
