"""``play-extract`` (spec 20 FR-2020, BR-2002, BR-2004; VC-2006, VC-2023, VC-2025)."""

from __future__ import annotations

import gzip
import json
import subprocess
from pathlib import Path
from typing import Any

import polars as pl
import pytest

from bid_model.cli import main
from bid_model.features import fnv1a32
from bid_model.io import BidModelError
from bid_model.play_extract import (
    OUTPUT_COLUMNS,
    extract_plays,
    split_of,
    trump_row_kept,
)
from bid_model.play_features import PLAY_FEATURE_NAMES, PlayInput, play_features
from tests.helpers import REPO_ROOT, write_run

HAND = ["AH", "KS", "2D", "9C", "5S"]


def play_row(
    game: str,
    hand_index: int,
    step: int,
    trump_card: str | None,
    legal: list[str] | None = None,
    chosen: str | None = None,
    points: int = 10,
) -> dict[str, Any]:
    """A 3-player lead decision of a ``--record plays`` run (nothing played yet)."""
    legal = legal if legal is not None else ["AH", "KS"]
    return {
        "game_id": game,
        "hand_index": hand_index,
        "step": step,
        "seat": 1,
        "decision_type": "play",
        "cards_dealt": 5,
        "dealer": 0,
        "trump_card": trump_card,
        "your_hand": HAND,
        "bids_so_far": [1, 2, 1],
        "tricks_won_so_far": [0, 0, 0],
        "current_trick": [],
        "cards_played_this_hand": [],
        "trick_number": 0,
        "legal_move_ids": [f"play:{c}" for c in legal],
        "chosen_move_id": f"play:{chosen or legal[0]}",
        "hand_points": points,
    }


def forced_follow(game: str, hand_index: int, step: int, trump: str | None) -> dict:
    """One legal move although the hand has 5 cards (a forced follow)."""
    row = play_row(game, hand_index, step, trump, legal=["KS"])
    row["seat"] = 2
    row["current_trick"] = [{"seat": 1, "card": "3S"}]
    row["cards_played_this_hand"] = ["3S"]
    return row


def make_run(
    datasets: Path,
    run_id: str,
    shards: list[list[dict[str, Any]]],
    record: Any = "plays",
) -> None:
    run_dir = write_run(datasets, run_id, shards)
    path = run_dir / "manifest.json"
    manifest = json.loads(path.read_text(encoding="utf-8"))
    if record is not None:
        manifest["params"] = {"record": record}
    path.write_text(json.dumps(manifest), encoding="utf-8")


def read_out(out: Path) -> pl.DataFrame:
    files = sorted(out.glob("*.parquet"))
    return pl.concat([pl.read_parquet(f) for f in files])


def synthetic_games(n_games: int) -> list[dict[str, Any]]:
    """Per game: 3 no-trump rows, 6 trump rows, 1 forced trump and 1 forced no-trump."""
    rows: list[dict[str, Any]] = []
    for g in range(n_games):
        game = f"s-{g}"
        step = 3
        for _ in range(3):
            rows.append(play_row(game, 0, step, None, points=g % 7))
            step += 1
        for _ in range(6):
            rows.append(play_row(game, 1, step, "5H", points=g % 7))
            step += 1
        rows.append(forced_follow(game, 1, step, "5H"))
        rows.append(forced_follow(game, 0, step + 1, None))
    return rows


def test_rules_on_synthetic_run(tmp_path: Path) -> None:
    """Given mixed rows, then forced rows go, no-trump rows stay, trump is sampled."""
    rows = synthetic_games(40)
    make_run(tmp_path / "ds", "r", [rows[: len(rows) // 2], rows[len(rows) // 2 :]])
    summary = extract_plays(["r"], tmp_path / "ds", tmp_path / "out")
    frame = read_out(tmp_path / "out")
    assert frame.columns == list(OUTPUT_COLUMNS)

    forced = [r for r in rows if len(r["legal_move_ids"]) == 1]
    assert summary.seen == len(rows)
    assert summary.forced == len(forced) == 80
    got = {(r["game_id"], r["hand_index"], r["step"]) for r in frame.to_dicts()}
    assert len(got) == frame.height
    for r in forced:  # a forced follow with cards_dealt > 1 is never present
        assert (r["game_id"], r["hand_index"], r["step"]) not in got

    expected: set[tuple[str, int, int]] = set()
    for r in rows:
        if len(r["legal_move_ids"]) < 2:
            continue
        key = (r["game_id"], r["hand_index"], r["step"])
        if r["trump_card"] is None or fnv1a32("|".join(map(str, key))) % 4 == 0:
            expected.add(key)
    assert got == expected
    no_trump = frame.filter(pl.col("regime") == "no_trump")
    assert no_trump.height == 40 * 3  # every no-trump row with >= 2 legal moves
    assert frame.filter(pl.col("regime") == "trump").height == summary.kept_trump
    assert 0 < summary.kept_trump < 40 * 6
    assert summary.trump_candidates == 40 * 6


def test_regime_follows_trump_card_and_label_is_hand_points(tmp_path: Path) -> None:
    """Given rows with and without trump_card, then regime and y come from the row."""
    rows = [
        play_row("a", 0, 3, None, points=4),
        play_row("a", 1, 3, "5H", points=13),
    ]
    # make sure the trump row survives the sample: search for a step that does
    step = next(s for s in range(3, 400) if trump_row_kept("a", 1, s))
    rows[1]["step"] = step
    make_run(tmp_path / "ds", "r", [rows])
    extract_plays(["r"], tmp_path / "ds", tmp_path / "out")
    frame = read_out(tmp_path / "out")
    by_hand = {r["hand_index"]: r for r in frame.to_dicts()}
    assert by_hand[0]["regime"] == "no_trump" and by_hand[0]["y"] == 4
    assert by_hand[1]["regime"] == "trump" and by_hand[1]["y"] == 13
    assert by_hand[0]["no_trump"] == 1.0 and by_hand[1]["no_trump"] == 0.0


def test_features_are_those_of_the_chosen_card(tmp_path: Path) -> None:
    """Given two legal cards and the second chosen, then the row holds its vector."""
    row = play_row("a", 0, 3, None, legal=["AH", "KS"], chosen="KS")
    make_run(tmp_path / "ds", "r", [[row]])
    extract_plays(["r"], tmp_path / "ds", tmp_path / "out")
    got = read_out(tmp_path / "out").row(0, named=True)
    want = play_features(PlayInput.from_mapping(row), "KS")
    assert [got[n] for n in PLAY_FEATURE_NAMES] == want
    other = play_features(PlayInput.from_mapping(row), "AH")
    assert want != other
    assert got["rank_value"] == 13.0


def test_whole_games_in_one_split_and_split_sizes(tmp_path: Path) -> None:
    """Given 3,000 games, then a game is in one split and sizes are 80/10/10 +-2pp."""
    n_games = 3000
    rows = []
    for g in range(n_games):
        rows.append(play_row(f"s-{g}", 0, 3, None))
        rows.append(play_row(f"s-{g}", 0, 4, None))
    make_run(tmp_path / "ds", "r", [rows[: len(rows) // 2], rows[len(rows) // 2 :]])
    summary = extract_plays(["r"], tmp_path / "ds", tmp_path / "out")
    frame = read_out(tmp_path / "out")
    per_game = frame.group_by("game_id").agg(pl.col("split").n_unique().alias("n"))
    assert per_game["n"].max() == 1
    for rec in frame.select("game_id", "split").unique().to_dicts():
        assert rec["split"] == split_of(rec["game_id"])
        bucket = fnv1a32(rec["game_id"]) % 100
        assert rec["split"] == (
            "train" if bucket < 80 else "validation" if bucket < 90 else "test"
        )
    shares = {k: v / frame.height for k, v in summary.kept_by_split}
    assert abs(shares["train"] - 0.80) < 0.02
    assert abs(shares["validation"] - 0.10) < 0.02
    assert abs(shares["test"] - 0.10) < 0.02


def test_output_is_deterministic_and_workers_do_not_matter(tmp_path: Path) -> None:
    """Given the same inputs, then the files are byte-identical (1 or 2 workers)."""
    rows = synthetic_games(30)
    third = len(rows) // 3
    make_run(
        tmp_path / "ds", "r", [rows[:third], rows[third : 2 * third], rows[2 * third :]]
    )
    extract_plays(["r"], tmp_path / "ds", tmp_path / "o1")
    extract_plays(["r"], tmp_path / "ds", tmp_path / "o2", workers=2)
    names = sorted(p.name for p in (tmp_path / "o1").glob("*.parquet"))
    assert names == [f"r-{i:05d}.parquet" for i in range(3)]
    for name in names:
        assert (tmp_path / "o1" / name).read_bytes() == (
            tmp_path / "o2" / name
        ).read_bytes()


def test_stale_files_are_removed(tmp_path: Path) -> None:
    """Given an out dir with an old part file, then only the new files remain."""
    make_run(tmp_path / "ds", "r", [[play_row("a", 0, 3, None)]])
    out = tmp_path / "out"
    out.mkdir()
    (out / "old.parquet").write_bytes(b"x")
    extract_plays(["r"], tmp_path / "ds", out)
    assert [p.name for p in out.glob("*.parquet")] == ["r-00000.parquet"]


@pytest.mark.parametrize("record", ["all", "bids", None])
def test_run_not_recorded_with_plays_is_rejected(tmp_path: Path, record: Any) -> None:
    """Given a --record all/bids run (or none noted), then it is rejected, no output."""
    make_run(tmp_path / "ds", "r", [[play_row("a", 0, 3, None)]], record=record)
    with pytest.raises(BidModelError, match="needs --record plays"):
        extract_plays(["r"], tmp_path / "ds", tmp_path / "out")
    assert not (tmp_path / "out").exists()  # nothing written
    argv = ["play-extract", "--run-id", "r", "--datasets", str(tmp_path / "ds"),
            "--out", str(tmp_path / "out")]  # fmt: skip
    assert main(argv) == 1


def test_cli_prints_counts(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    """Given a run, when play-extract runs, then it exits 0 and prints the counts."""
    make_run(tmp_path / "ds", "r", [synthetic_games(5)])
    argv = ["play-extract", "--run-id", "r", "--datasets", str(tmp_path / "ds"),
            "--out", str(tmp_path / "out")]  # fmt: skip
    assert main(argv) == 0
    text = capsys.readouterr().out
    assert "play-extract: kept" in text and "no_trump 15" in text


# ------------------------------------------------------------- real smoke run
@pytest.fixture(scope="module")
def smoke_run(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, str]:
    """A real 6-game, 2-shard, 3-player `--record plays` run from the generator."""
    datasets = tmp_path_factory.mktemp("play-datasets")
    subprocess.run(
        [
            "pnpm",
            "generate-data",
            "run",
            "--run-id",
            "p",
            "--preset",
            "argentina-fidepo",
            "--players",
            "3",
            "--games",
            "6",
            "--shard-size",
            "3",
            "--record",
            "plays",
            "--strategies",
            "random,random,random",
            "--workers",
            "1",
            "--out",
            str(datasets),
        ],  # fmt: skip
        cwd=REPO_ROOT,
        check=True,
        capture_output=True,
        timeout=180,
    )
    return datasets, "p"


def _jsonl(path: Path) -> list[dict[str, Any]]:
    return [json.loads(x) for x in gzip.decompress(path.read_bytes()).splitlines()]


def test_real_run_rules_and_labels(smoke_run: tuple[Path, str], tmp_path: Path) -> None:
    """VC-2006 / VC-2025 / VC-2023 on a real run written by `--record plays`."""
    datasets, run_id = smoke_run
    summary = extract_plays([run_id], datasets, tmp_path)
    frame = read_out(tmp_path)

    raw: list[dict[str, Any]] = []
    points: dict[tuple[str, int], list[int]] = {}
    for shard in sorted((datasets / run_id / "shards").glob("*.decisions.jsonl.gz")):
        raw += _jsonl(shard)
        hands = shard.with_name(shard.name.replace("decisions", "hands"))
        for h in _jsonl(hands):
            points[(h["game_id"], h["hand_index"])] = h["points_by_seat"]
    assert all(r["decision_type"] == "play" for r in raw)
    assert not any(k.startswith("hidden_") for r in raw for k in r)

    expected: dict[tuple[str, int, int], dict[str, Any]] = {}
    for r in raw:
        if len(r["legal_move_ids"]) < 2:
            continue
        key = (r["game_id"], r["hand_index"], r["step"])
        if r["trump_card"] is None or trump_row_kept(*key):
            expected[key] = r
    assert any(len(r["legal_move_ids"]) == 1 and r["cards_dealt"] > 1 for r in raw)
    got = {(r["game_id"], r["hand_index"], r["step"]): r for r in frame.to_dicts()}
    assert got.keys() == expected.keys() and frame.height == len(got)
    assert summary.kept == frame.height and summary.seen == len(raw)
    assert summary.kept_trump > 0 and summary.kept_no_trump > 0

    for key, rec in got.items():  # BR-2002 and BR-2004 on every extracted row
        src = expected[key]
        assert rec["regime"] == ("no_trump" if src["trump_card"] is None else "trump")
        assert rec["y"] == points[(rec["game_id"], rec["hand_index"])][rec["seat"]]
        assert rec["y"] == src["hand_points"]
        assert rec["split"] == split_of(rec["game_id"])

    stride = max(1, frame.height // 100)  # VC-2025: 100 rows, fixed stride
    sampled = frame.to_dicts()[::stride][:100]
    assert len(sampled) == 100
    for rec in sampled:
        assert rec["y"] == points[(rec["game_id"], rec["hand_index"])][rec["seat"]]


def test_real_run_features_match_play_features(
    smoke_run: tuple[Path, str], tmp_path: Path
) -> None:
    """Given a real run, then each row's vector is that of the chosen card."""
    datasets, run_id = smoke_run
    extract_plays([run_id], datasets, tmp_path)
    frame = read_out(tmp_path)
    raw = {
        (r["game_id"], r["hand_index"], r["step"]): r
        for shard in sorted((datasets / run_id / "shards").glob("*.decisions.jsonl.gz"))
        for r in _jsonl(shard)
    }
    for rec in frame.to_dicts()[::25]:
        src = raw[(rec["game_id"], rec["hand_index"], rec["step"])]
        card = src["chosen_move_id"].removeprefix("play:")
        want = play_features(PlayInput.from_mapping(src), card)
        assert [rec[n] for n in PLAY_FEATURE_NAMES] == want
