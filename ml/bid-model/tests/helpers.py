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
