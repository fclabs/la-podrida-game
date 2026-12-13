"""``play-extract``: recorded play decisions to training rows (spec 20 FR-2020).

One row per play decision of a ``--record plays`` run: the 29 features of the CHOSEN
card (``play_features``), the label ``y = hand_points`` (BR-2004, as scored by the
game), the ``regime`` (``no_trump`` iff ``trump_card`` is null, BR-2002), the ``split``
and the keys. Rows with exactly one legal move are dropped; every other no-trump row is
kept; a trump row is kept iff ``fnv1a32("<game_id>|<hand_index>|<step>") % 4 == 0``
(decided before any feature is computed). Streaming: one Parquet file per (run, shard),
written as soon as the shard is processed. The output depends only on the inputs.
"""

from __future__ import annotations

from collections.abc import Sequence
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from pathlib import Path
from typing import Final, NamedTuple

import numpy as np
import polars as pl

from bid_model.features import fnv1a32
from bid_model.io import BidModelError, Run, load_run, read_play_rows, verify_run
from bid_model.play_features import PLAY_FEATURE_NAMES, PlayInput, play_features

__all__ = [
    "KEY_COLUMNS",
    "OUTPUT_COLUMNS",
    "PlayExtractSummary",
    "extract_plays",
    "split_of",
    "trump_row_kept",
]

KEY_COLUMNS: Final[tuple[str, ...]] = ("game_id", "hand_index", "step", "seat")
OUTPUT_COLUMNS: Final[tuple[str, ...]] = (
    *KEY_COLUMNS,
    "regime",
    "split",
    *PLAY_FEATURE_NAMES,
    "y",
)
_PLAY_PREFIX: Final[str] = "play:"
_REGIMES: Final[tuple[str, str]] = ("trump", "no_trump")
_SPLITS: Final[tuple[str, ...]] = ("train", "validation", "test")


def split_of(game_id: str) -> str:
    """``train`` (bucket < 80), ``validation`` (< 90) or ``test``; whole games."""
    bucket = fnv1a32(game_id) % 100
    return "train" if bucket < 80 else "validation" if bucket < 90 else "test"


def trump_row_kept(game_id: str, hand_index: int, step: int) -> bool:
    """The deterministic 1-in-4 sample of trump rows (FR-2020)."""
    return fnv1a32(f"{game_id}|{hand_index}|{step}") % 4 == 0


@dataclass(frozen=True, slots=True)
class PlayExtractSummary:
    """Row counts: ``seen`` play rows, ``forced`` dropped (one legal move), ``kept``."""

    seen: int = 0
    forced: int = 0
    trump_candidates: int = 0
    kept_trump: int = 0
    kept_no_trump: int = 0
    kept_by_split: tuple[tuple[str, int], ...] = ()

    @property
    def kept(self) -> int:
        return self.kept_trump + self.kept_no_trump


def _check_record_mode(run: Run) -> None:
    """The contract is ``--record plays`` (D-015); other modes are rejected."""
    params = run.manifest.get("params")
    mode = params.get("record") if isinstance(params, dict) else None
    if mode != "plays":
        raise BidModelError(
            f'run "{run.run_id}" was recorded with --record {mode}; '
            "play-extract needs --record plays"
        )


class _ShardCounts(NamedTuple):
    seen: int
    forced: int
    trump_candidates: int
    kept_trump: int
    kept_no_trump: int
    by_split: dict[str, int]


def _extract_shard(task: tuple[str, Path, Path]) -> _ShardCounts:
    """Processes one shard file and writes its Parquet file; returns the counts."""
    _run_id, source, target = task
    rows = read_play_rows(source)
    seen = rows.height
    multi = rows.filter(pl.col("legal_move_ids").list.len() >= 2)
    forced = seen - multi.height
    records = multi.rows(named=True)
    splits: dict[str, str] = {}
    keep: list[dict[str, object]] = []
    trump_candidates = 0
    for rec in records:
        if rec["trump_card"] is not None:
            trump_candidates += 1
            key = (
                str(rec["game_id"]),
                int(str(rec["hand_index"])),
                int(str(rec["step"])),
            )
            if not trump_row_kept(*key):
                continue
        keep.append(rec)
    matrix = np.empty((len(keep), len(PLAY_FEATURE_NAMES)), dtype=np.float64)
    for i, rec in enumerate(keep):
        card = str(rec["chosen_move_id"]).removeprefix(_PLAY_PREFIX)
        matrix[i] = play_features(PlayInput.from_mapping(rec), card)
        game = str(rec["game_id"])
        if game not in splits:
            splits[game] = split_of(game)
    regime = ["no_trump" if r["trump_card"] is None else "trump" for r in keep]
    split = [splits[str(r["game_id"])] for r in keep]
    frame = pl.DataFrame(
        [
            pl.Series("game_id", [r["game_id"] for r in keep], dtype=pl.String),
            pl.Series("hand_index", [r["hand_index"] for r in keep], dtype=pl.Int64),
            pl.Series("step", [r["step"] for r in keep], dtype=pl.Int64),
            pl.Series("seat", [r["seat"] for r in keep], dtype=pl.Int64),
            pl.Series("regime", regime, dtype=pl.String),
            pl.Series("split", split, dtype=pl.String),
            *[
                pl.Series(name, matrix[:, j])
                for j, name in enumerate(PLAY_FEATURE_NAMES)
            ],
            pl.Series("y", [r["hand_points"] for r in keep], dtype=pl.Int64),
        ]
    ).select(OUTPUT_COLUMNS)
    frame.write_parquet(target)
    return _ShardCounts(
        seen,
        forced,
        trump_candidates,
        regime.count("trump"),
        regime.count("no_trump"),
        {name: split.count(name) for name in _SPLITS},
    )


def extract_plays(
    run_ids: Sequence[str],
    datasets: Path,
    out: Path,
    workers: int = 1,
) -> PlayExtractSummary:
    """Writes ``out/<run-id>-<shard:05d>.parquet`` for every shard of every run.

    Nothing is written if a run fails its checks (manifest, shard SHA-256, record
    mode). Existing ``*.parquet`` files of ``out`` are removed first.
    """
    if workers < 1:
        raise BidModelError("--workers must be at least 1")
    runs = [load_run(datasets, r) for r in run_ids]
    for run in runs:
        _check_record_mode(run)
        verify_run(run)
    out.mkdir(parents=True, exist_ok=True)
    for stale in out.glob("*.parquet"):
        stale.unlink()
    tasks = [
        (run.run_id, path, out / f"{run.run_id}-{shard:05d}.parquet")
        for run in runs
        for shard, path, _sha in run.decision_files
    ]
    seen = forced = candidates = kept_trump = kept_no_trump = 0
    by_split = dict.fromkeys(_SPLITS, 0)
    with ProcessPoolExecutor(max_workers=workers) as pool:
        results = (
            map(_extract_shard, tasks)
            if workers == 1
            else pool.map(_extract_shard, tasks)
        )
        for result in results:
            seen += result.seen
            forced += result.forced
            candidates += result.trump_candidates
            kept_trump += result.kept_trump
            kept_no_trump += result.kept_no_trump
            for name, count in result.by_split.items():
                by_split[name] += count
    return PlayExtractSummary(
        seen=seen,
        forced=forced,
        trump_candidates=candidates,
        kept_trump=kept_trump,
        kept_no_trump=kept_no_trump,
        kept_by_split=tuple(by_split.items()),
    )
