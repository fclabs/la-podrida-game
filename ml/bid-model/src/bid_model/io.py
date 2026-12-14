"""Reading a generator run directory (spec 12 layout, spec 15 versions 2/4)."""

from __future__ import annotations

import gzip
import hashlib
import json
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final

import polars as pl

if TYPE_CHECKING:
    from polars._typing import SchemaDict

__all__ = [
    "DECISION_COLUMNS",
    "Q_DECISION_COLUMNS",
    "EXPECTED_GENERATOR_VERSION",
    "EXPECTED_SCHEMA_VERSION",
    "PLAY_DECISION_COLUMNS",
    "BidModelError",
    "Run",
    "iter_bid_shards",
    "load_run",
    "read_play_rows",
    "verify_run",
]

EXPECTED_SCHEMA_VERSION: Final[int] = 2
EXPECTED_GENERATOR_VERSION: Final[int] = 4

# Explicit allow-list of the columns read from a decisions shard (BR-1502, FR-1531):
# the player-view columns at decision time, the play mode, and the one label `y`.
# No `hidden_*` column is ever read.
DECISION_COLUMNS: Final[dict[str, Any]] = {
    "game_id": pl.String,
    "hand_index": pl.Int64,
    "seat": pl.Int64,
    "decision_type": pl.String,
    "cards_dealt": pl.Int64,
    "dealer": pl.Int64,
    "trump_card": pl.String,
    "your_hand": pl.List(pl.String),
    "bids_so_far": pl.List(pl.Int64),
    "play_mode": pl.String,
    "hand_tricks_won": pl.Int64,
}


class BidModelError(Exception):
    """A failure reported as one ``bid-model: <problem>`` line (exit code 1)."""


@dataclass(frozen=True, slots=True)
class Run:
    run_id: str
    directory: Path
    manifest: dict[str, Any]

    @property
    def decision_files(self) -> list[tuple[int, Path, str]]:
        """``(shard, path, sha256)`` of every shard's decisions file, in shard order."""
        out: list[tuple[int, Path, str]] = []
        for entry in self.manifest["shards"]:
            info = entry["files"]["decisions"]
            out.append(
                (int(entry["shard"]), self.directory / info["path"], info["sha256"])
            )
        return out


def load_run(datasets: Path, run_id: str) -> Run:
    """Reads and checks the manifest of ``<datasets>/<run_id>`` (no shard is read)."""
    directory = datasets / run_id
    path = directory / "manifest.json"
    try:
        manifest = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise BidModelError(f"manifest not found: {path}") from None
    except (OSError, ValueError) as exc:
        raise BidModelError(f"cannot read manifest {path}: {exc}") from None
    schema = manifest.get("schema_version")
    generator = manifest.get("generator_version")
    if schema != EXPECTED_SCHEMA_VERSION or generator != EXPECTED_GENERATOR_VERSION:
        raise BidModelError(
            f'run "{run_id}" was written by schema {schema}/generator {generator}; '
            f"this build needs {EXPECTED_SCHEMA_VERSION}/{EXPECTED_GENERATOR_VERSION}"
        )
    for entry in manifest.get("shards", []):
        if entry.get("status") != "complete":
            raise BidModelError(
                f'run "{run_id}" shard {entry.get("shard")} is not complete'
            )
    return Run(run_id=run_id, directory=directory, manifest=manifest)


def _sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(1 << 20):
            digest.update(chunk)
    return digest.hexdigest()


def verify_run(run: Run) -> None:
    """Checks every decisions shard's SHA-256 against the manifest (FR-1530)."""
    for shard, path, expected in run.decision_files:
        try:
            actual = _sha256(path)
        except OSError as exc:
            raise BidModelError(
                f'run "{run.run_id}" shard {shard}: cannot read {path}: {exc}'
            ) from None
        if actual != expected:
            raise BidModelError(
                f'run "{run.run_id}" shard {shard}: SHA-256 differs from the manifest'
            )


Q_DECISION_COLUMNS: Final[dict[str, Any]] = {
    **DECISION_COLUMNS,
    "hand_bid": pl.Int64,
    "hand_points": pl.Int64,
}


def read_bid_rows(
    path: Path, columns: dict[str, Any] = DECISION_COLUMNS
) -> pl.DataFrame:
    """One decisions shard as its ``bid`` rows (allow-listed columns only)."""
    schema: SchemaDict = dict(columns)
    data = gzip.decompress(path.read_bytes())
    frame = pl.read_ndjson(data, schema=schema)
    return frame.filter(pl.col("decision_type") == "bid")


def iter_bid_shards(
    run: Run, columns: dict[str, Any] = DECISION_COLUMNS
) -> Iterator[tuple[int, pl.DataFrame]]:
    """Yields ``(shard, bid rows)`` one shard at a time (NFR-1502)."""
    for shard, path, _sha in run.decision_files:
        yield shard, read_bid_rows(path, columns)


# Columns read from a ``--record plays`` decisions shard (spec 20 FR-2020). No
# ``hidden_*`` column exists in such a run and none is ever read.
PLAY_DECISION_COLUMNS: Final[dict[str, Any]] = {
    "game_id": pl.String,
    "hand_index": pl.Int64,
    "step": pl.Int64,
    "seat": pl.Int64,
    "decision_type": pl.String,
    "cards_dealt": pl.Int64,
    "dealer": pl.Int64,
    "trump_card": pl.String,
    "your_hand": pl.List(pl.String),
    "bids_so_far": pl.List(pl.Int64),
    "tricks_won_so_far": pl.List(pl.Int64),
    "current_trick": pl.List(pl.Struct({"seat": pl.Int64, "card": pl.String})),
    "cards_played_this_hand": pl.List(pl.String),
    "trick_number": pl.Int64,
    "legal_move_ids": pl.List(pl.String),
    "chosen_move_id": pl.String,
    "hand_points": pl.Int64,
}


def read_play_rows(path: Path) -> pl.DataFrame:
    """One decisions shard as its ``play`` rows (allow-listed columns only)."""
    schema: SchemaDict = dict(PLAY_DECISION_COLUMNS)
    data = gzip.decompress(path.read_bytes())
    frame = pl.read_ndjson(data, schema=schema)
    return frame.filter(pl.col("decision_type") == "play")
