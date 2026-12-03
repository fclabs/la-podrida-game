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


def q_row(
    game: int,
    seat: int = 1,
    bid: int = 1,
    tricks: int = 1,
    play_mode: str | None = "to-bid",
    hidden: object | None = None,
) -> dict[str, Any]:
    """A ``--record bids`` row with the Q columns; ``hidden`` fills ``hidden_*``."""
    row = bid_row(game, seat=seat, play_mode=play_mode, y=tricks)
    row["hand_bid"] = bid
    row["hand_points"] = tricks + (10 if tricks == bid else 0)
    if hidden is not None:
        row["hidden_hands"] = hidden
        row["hidden_trump_order"] = hidden
    return row


def write_q4_features(
    out: Path,
    n_games: int,
    rows_per_game: int = 4,
    seed: int = 7,
    bid_span: int = 2,
    bid_low: int = 0,
) -> int:
    """Writes ``<out>/part-00000.parquet``: synthetic q4 rows (49 inputs + targets).

    ``hand_tricks_won`` equals ``n_trumps``; ``bid`` is ``n_trumps`` plus an offset
    in ``-bid_low..bid_span - 1`` (floored at 0), so ``made`` (tricks equal the bid)
    is a function of ``bid_minus_est``. Returns rows.
    """
    import numpy as np
    import polars as pl

    from bid_model.features_v3 import FEATURE_NAMES_V3

    rng = np.random.default_rng(seed)
    n = n_games * rows_per_game
    trumps = rng.integers(0, 4, n)
    bid = np.maximum(trumps + rng.integers(-bid_low, bid_span, n), 0)
    data: dict[str, Any] = {
        "game_id": [f"s-{g}" for g in range(n_games) for _ in range(rows_per_game)],
        "hand_index": np.zeros(n, dtype=np.int64),
        "seat": rng.integers(0, 4, n),
    }
    for name in FEATURE_NAMES_V3:
        data[name] = rng.normal(0, 1, n)
    data["n_trumps"] = trumps.astype(np.float64)
    data["bid"] = bid.astype(np.float64)
    data["bid_minus_est"] = (bid - trumps).astype(np.float64)
    made = (bid == trumps).astype(np.int64)
    data["hand_tricks_won"] = trumps.astype(np.int64)
    data["hand_points"] = trumps + 10 * made
    data["made"] = made
    out.mkdir(parents=True, exist_ok=True)
    pl.DataFrame(data).write_parquet(out / "part-00000.parquet")
    return n


def constant_q_model(value: float) -> dict[str, Any]:
    """A ``bid-q-v3.json``-shaped model that predicts ``value`` for every row."""
    tree = {
        "feature": [-2],
        "threshold": [0.0],
        "left": [-1],
        "right": [-1],
        "value": [0.0],
    }
    return {"base_score": value, "trees": [tree]}
