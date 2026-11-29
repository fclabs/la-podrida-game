"""Test helpers: a synthetic generator run and the repository root."""

from __future__ import annotations

import gzip
import hashlib
import json
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]
FIXTURE = REPO_ROOT / "tests" / "fixtures" / "bid-features.json"


def bid_row(
    game: int,
    seat: int = 1,
    play_mode: str | None = "natural",
    y: int = 1,
    hand: list[str] | None = None,
    hidden: bool = False,
) -> dict[str, Any]:
    row: dict[str, Any] = {
        "game_id": f"g-{game}",
        "hand_index": 0,
        "step": 0,
        "seat": seat,
        "decision_type": "bid",
        "cards_dealt": 3,
        "dealer": 0,
        "trump_card": "5H",
        "your_hand": hand or ["AH", "KS", "2D"],
        "bids_so_far": [None, 1, None, None],
        "play_mode": play_mode,
        "hand_tricks_won": y,
    }
    if hidden:
        row["hidden_hands"] = [["9C", "9D", "9S"]]
    return row


def write_run(
    datasets: Path,
    run_id: str,
    shards: list[list[dict[str, Any]]],
    schema_version: int = 2,
    generator_version: int = 3,
) -> Path:
    """Writes a run directory whose decisions shards hold the given rows."""
    run_dir = datasets / run_id
    (run_dir / "shards").mkdir(parents=True, exist_ok=True)
    entries: list[dict[str, Any]] = []
    for index, rows in enumerate(shards):
        rel = f"shards/shard-{index:05d}.decisions.jsonl.gz"
        text = "".join(json.dumps(r) + "\n" for r in rows)
        data = gzip.compress(text.encode("utf-8"), mtime=0)
        (run_dir / rel).write_bytes(data)
        entries.append(
            {
                "shard": index,
                "games": 1,
                "status": "complete",
                "files": {
                    "decisions": {
                        "path": rel,
                        "bytes": len(data),
                        "sha256": hashlib.sha256(data).hexdigest(),
                        "rows": len(rows),
                    }
                },
            }
        )
    manifest = {
        "schema_version": schema_version,
        "generator_version": generator_version,
        "run_id": run_id,
        "shards": entries,
    }
    (run_dir / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    return run_dir


def write_features(
    out: Path,
    n_games: int,
    rows_per_game: int = 4,
    noise: bool = False,
    seed: int = 7,
) -> int:
    """Writes ``<out>/natural/part-00000.parquet`` of synthetic feature rows.

    ``y`` equals ``n_trumps`` (a known function of one feature) unless ``noise``,
    when it is drawn independently of every feature. Returns the row count.
    """
    import numpy as np
    import polars as pl

    from bid_model.features import FEATURE_NAMES, INT_FEATURES

    rng = np.random.default_rng(seed)
    n = n_games * rows_per_game
    cards = rng.integers(1, 6, n)
    trumps = rng.integers(0, 4, n)
    y = rng.integers(0, 4, n) if noise else trumps
    data: dict[str, Any] = {
        "game_id": [f"s-{g}" for g in range(n_games) for _ in range(rows_per_game)],
        "hand_index": np.zeros(n, dtype=np.int64),
        "seat": rng.integers(0, 4, n),
        "play_mode": ["natural"] * n,
    }
    for name in FEATURE_NAMES:
        if name in INT_FEATURES:
            data[name] = np.zeros(n, dtype=np.int64)
        else:
            data[name] = np.zeros(n, dtype=np.float64)
    data["n_players"] = np.full(n, 4, dtype=np.int64)
    data["cards_dealt"] = cards
    data["n_trumps"] = trumps
    data["est_baseline"] = rng.uniform(0, 3, n)
    data["y"] = y
    directory = out / "natural"
    directory.mkdir(parents=True, exist_ok=True)
    pl.DataFrame(data).write_parquet(directory / "part-00000.parquet")
    return n
