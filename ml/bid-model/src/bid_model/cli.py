"""Command line of ``bid-model`` (spec 7.7). Exit codes: 0 success, 1 any failure."""

from __future__ import annotations

import argparse
import sys
from collections.abc import Sequence
from pathlib import Path
from typing import NoReturn

from bid_model.extract import DEFAULT_MAX_ROWS, extract
from bid_model.io import BidModelError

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
    except BidModelError as exc:
        print(f"bid-model: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
