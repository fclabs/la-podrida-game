"""``extract``: raw bid rows to feature rows in Parquet (spec FR-1530..FR-1532)."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Final

import numpy as np
import polars as pl

from bid_model.features import FEATURE_NAMES, INT_FEATURES, BidInput, bid_features
from bid_model.io import BidModelError, iter_bid_shards, load_run, verify_run

__all__ = [
    "DEFAULT_MAX_ROWS",
    "KEY_COLUMNS",
    "OUTPUT_COLUMNS",
    "ExtractSummary",
    "extract",
]

DEFAULT_MAX_ROWS: Final[int] = 10_000_000
KEY_COLUMNS: Final[tuple[str, ...]] = ("game_id", "hand_index", "seat")
OUTPUT_COLUMNS: Final[tuple[str, ...]] = (
    *KEY_COLUMNS,
    "play_mode",
    *FEATURE_NAMES,
    "y",
)
_ROWS_PER_NATURAL_FILE: Final[int] = 1_000_000
_ORDER: Final[str] = "_order"
_KEY: Final[str] = "_key"


@dataclass(frozen=True, slots=True)
class ExtractSummary:
    natural_rows: int
    natural_candidates: int
    bidplay_rows: int
    dropped_null_play_mode: int


def _feature_frame(shard_rows: pl.DataFrame) -> pl.DataFrame:
    """Output-column frame of a shard's bid rows (all of them have a play mode)."""
    matrix = np.empty((shard_rows.height, len(FEATURE_NAMES)), dtype=np.float64)
    columns = shard_rows.select(
        "cards_dealt", "dealer", "seat", "trump_card", "your_hand", "bids_so_far"
    ).rows()
    for i, (cards_dealt, dealer, seat, trump, hand, bids) in enumerate(columns):
        matrix[i] = bid_features(
            BidInput(
                n_players=len(bids),
                cards_dealt=cards_dealt,
                dealer=dealer,
                seat=seat,
                trump_card=trump,
                your_hand=hand,
                bids_so_far=bids,
            )
        )
    feature_cols = [
        pl.Series(
            name,
            matrix[:, j].astype(np.int64) if name in INT_FEATURES else matrix[:, j],
        )
        for j, name in enumerate(FEATURE_NAMES)
    ]
    return pl.DataFrame(
        [
            shard_rows["game_id"],
            shard_rows["hand_index"],
            shard_rows["seat"],
            shard_rows["play_mode"],
            *feature_cols,
            shard_rows["hand_tricks_won"].alias("y"),
        ]
    ).select(OUTPUT_COLUMNS)


def _write_parts(frame: pl.DataFrame, directory: Path) -> None:
    for part, start in enumerate(
        range(0, max(frame.height, 1), _ROWS_PER_NATURAL_FILE)
    ):
        frame.slice(start, _ROWS_PER_NATURAL_FILE).write_parquet(
            directory / f"part-{part:05d}.parquet"
        )


def extract(
    run_ids: list[str],
    datasets: Path,
    out: Path,
    max_rows: int = DEFAULT_MAX_ROWS,
    seed: int = 1,
) -> ExtractSummary:
    """Extracts the features of every ``bid`` row of the runs into ``out``.

    ``natural`` rows (uniformly sampled down to ``max_rows``) go to ``out/natural/``;
    ``to-bid`` rows (all of them, analysis only) go to ``out/bidplay/``; rows whose
    ``play_mode`` is null are dropped. Nothing is written if a run fails its checks.
    """
    if max_rows < 1:
        raise BidModelError("--max-rows must be at least 1")
    runs = [load_run(datasets, run_id) for run_id in run_ids]
    for run in runs:
        verify_run(run)

    natural_dir = out / "natural"
    bidplay_dir = out / "bidplay"
    for directory in (natural_dir, bidplay_dir):
        directory.mkdir(parents=True, exist_ok=True)
        for stale in directory.glob("*.parquet"):
            stale.unlink()

    kept: pl.DataFrame | None = None  # natural rows with the smallest random keys
    order = 0
    candidates = bidplay_rows = dropped = 0
    for run_index, run in enumerate(runs):
        for shard, rows in iter_bid_shards(run):
            dropped += rows.filter(pl.col("play_mode").is_null()).height
            rows = rows.filter(pl.col("play_mode").is_not_null())
            frame = _feature_frame(rows)

            bidplay = frame.filter(pl.col("play_mode") == "to-bid")
            if bidplay.height:
                bidplay.write_parquet(bidplay_dir / f"{run.run_id}-{shard:05d}.parquet")
                bidplay_rows += bidplay.height

            natural = frame.filter(pl.col("play_mode") == "natural")
            candidates += natural.height
            rng = np.random.default_rng([seed, run_index, shard])
            natural = natural.with_columns(
                pl.Series(_KEY, rng.random(natural.height)),
                pl.Series(
                    _ORDER, np.arange(order, order + natural.height, dtype=np.int64)
                ),
            )
            order += natural.height
            kept = natural if kept is None else pl.concat([kept, natural])
            if kept.height > max_rows:
                kept = kept.sort(_KEY).head(max_rows)

    if kept is None:
        kept = pl.DataFrame(
            schema={**_empty_schema(), _KEY: pl.Float64, _ORDER: pl.Int64}
        )
    natural_final = kept.sort(_ORDER).drop(_KEY, _ORDER)
    _write_parts(natural_final, natural_dir)
    return ExtractSummary(
        natural_rows=natural_final.height,
        natural_candidates=candidates,
        bidplay_rows=bidplay_rows,
        dropped_null_play_mode=dropped,
    )


def _empty_schema() -> dict[str, pl.DataType | type[pl.DataType]]:
    schema: dict[str, pl.DataType | type[pl.DataType]] = {
        "game_id": pl.String,
        "hand_index": pl.Int64,
        "seat": pl.Int64,
        "play_mode": pl.String,
    }
    for name in FEATURE_NAMES:
        schema[name] = pl.Int64 if name in INT_FEATURES else pl.Float64
    schema["y"] = pl.Int64
    return schema
