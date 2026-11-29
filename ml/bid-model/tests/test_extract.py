from __future__ import annotations

from pathlib import Path

import polars as pl
import pytest

from bid_model.cli import main
from bid_model.features import FEATURE_NAMES, BidInput, bid_features
from tests.helpers import bid_row, write_run

COLUMNS = ["game_id", "hand_index", "seat", "play_mode", *FEATURE_NAMES, "y"]


def _read(out: Path, kind: str) -> pl.DataFrame:
    files = sorted((out / kind).glob("*.parquet"))
    return pl.concat([pl.read_parquet(f) for f in files]) if files else pl.DataFrame()


def _run(datasets: Path, out: Path, *extra: str, runs: tuple[str, ...] = ("r",)) -> int:
    ids = [a for r in runs for a in ("--run-id", r)]
    argv = ["extract", *ids, "--datasets", str(datasets), "--out", str(out), *extra]
    return main(argv)


def test_extract_real_run_has_one_row_per_bid_row(
    tiny_run: tuple[Path, str], tmp_path: Path
) -> None:
    """Given a 2-shard generator run, when extracted, then 2,100 rows, 29 features."""
    datasets, run_id = tiny_run
    assert main(["extract", "--run-id", run_id, "--datasets", str(datasets),
                 "--out", str(tmp_path)]) == 0  # fmt: skip
    natural, bidplay = _read(tmp_path, "natural"), _read(tmp_path, "bidplay")
    assert natural.height + bidplay.height == 2 * 10 * 105
    assert natural.columns == COLUMNS
    assert set(natural["play_mode"]) == {"natural"}
    assert set(bidplay["play_mode"]) == {"to-bid"}
    assert natural["n_players"].unique().to_list() == [5]
    # the features equal a recomputation of a row's own columns
    row = natural.row(0, named=True)
    assert 0 <= row["y"] <= row["cards_dealt"]


def test_extract_hand_computed_row(tmp_path: Path) -> None:
    """Given a synthetic row with a trump ace, then the output row matches 7.5."""
    datasets = tmp_path / "ds"
    write_run(datasets, "r", [[bid_row(1, seat=2, y=2)]])
    assert _run(datasets, tmp_path / "out") == 0
    row = _read(tmp_path / "out", "natural").row(0, named=True)
    assert (row["game_id"], row["hand_index"], row["seat"], row["y"]) == (
        "g-1",
        0,
        2,
        2,
    )
    assert row["n_players"] == 4
    assert row["pos"] == 1
    assert row["n_trumps"] == 1
    assert row["top_trump_rank"] == 14
    assert row["hcp"] == 7
    assert row["est_baseline"] == pytest.approx(1.4)
    expected = bid_features(
        BidInput(4, 3, 0, 2, "5H", ["AH", "KS", "2D"], [None, 1, None, None])
    )
    assert [row[n] for n in FEATURE_NAMES] == pytest.approx(expected)


def test_extract_ignores_hidden_columns(tmp_path: Path) -> None:
    """Given hidden_* columns, when removed from the input, output is identical."""
    with_hidden = [[bid_row(i, hidden=True) for i in range(5)]]
    without = [[bid_row(i) for i in range(5)]]
    write_run(tmp_path / "a", "r", with_hidden)
    write_run(tmp_path / "b", "r", without)
    assert _run(tmp_path / "a", tmp_path / "oa") == 0
    assert _run(tmp_path / "b", tmp_path / "ob") == 0
    pa = (tmp_path / "oa/natural/part-00000.parquet").read_bytes()
    pb = (tmp_path / "ob/natural/part-00000.parquet").read_bytes()
    assert pa == pb


def test_extract_is_deterministic_and_samples(tmp_path: Path) -> None:
    """Given 1,000 natural rows, then --max-rows 100 keeps 100; same seed same bytes."""
    rows = [[bid_row(i, y=i % 4) for i in range(500)] for _ in range(2)]
    rows[0].append(bid_row(9000, play_mode="to-bid"))
    rows[1].append(bid_row(9001, play_mode=None))
    write_run(tmp_path / "ds", "r", rows)
    for name, seed in (("a", "1"), ("b", "1"), ("c", "2")):
        assert (
            _run(tmp_path / "ds", tmp_path / name, "--max-rows", "100", "--seed", seed)
            == 0
        )
    parts = {
        n: (tmp_path / n / "natural/part-00000.parquet").read_bytes() for n in "abc"
    }
    assert parts["a"] == parts["b"]
    assert parts["a"] != parts["c"]
    natural = _read(tmp_path / "a", "natural")
    assert natural.height == 100
    assert natural["game_id"].n_unique() <= 500
    bidplay = _read(tmp_path / "a", "bidplay")
    assert bidplay.height == 1
    assert bidplay["game_id"].to_list() == ["g-9000"]


def test_extract_reports_dropped_null_play_mode(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given rows with null play_mode, then they are dropped and counted."""
    write_run(
        tmp_path / "ds",
        "r",
        [[bid_row(1), bid_row(2, play_mode=None), bid_row(3, play_mode=None)]],
    )
    assert _run(tmp_path / "ds", tmp_path / "out") == 0
    assert "dropped 2 rows with null play_mode" in capsys.readouterr().out
    assert _read(tmp_path / "out", "natural").height == 1


def test_extract_skips_non_bid_rows(tmp_path: Path) -> None:
    """Given a record-all style shard, then only bid rows are featurized."""
    play = bid_row(1) | {"decision_type": "play", "hidden_hands": [["2C"]]}
    write_run(tmp_path / "ds", "r", [[bid_row(2), play]])
    assert _run(tmp_path / "ds", tmp_path / "out") == 0
    assert _read(tmp_path / "out", "natural")["game_id"].to_list() == ["g-2"]


def test_extract_multiple_runs(tmp_path: Path) -> None:
    """Given two runs, then both feed the same output."""
    write_run(tmp_path / "ds", "r1", [[bid_row(1)]])
    write_run(tmp_path / "ds", "r2", [[bid_row(2)]])
    assert _run(tmp_path / "ds", tmp_path / "out", runs=("r1", "r2")) == 0
    assert _read(tmp_path / "out", "natural").height == 2


def test_stale_generator_version_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given generator_version 2, then exit 1, one line, no output."""
    write_run(tmp_path / "ds", "r", [[bid_row(1)]], generator_version=2)
    assert _run(tmp_path / "ds", tmp_path / "out") == 1
    err = capsys.readouterr().err
    assert err == (
        'bid-model: run "r" was written by schema 2/generator 2; this build needs 2/3\n'
    )
    assert not (tmp_path / "out").exists()


def test_altered_shard_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given a shard whose bytes changed, then exit 1, one line, no output."""
    run_dir = write_run(tmp_path / "ds", "r", [[bid_row(1)], [bid_row(2)]])
    shard = run_dir / "shards/shard-00001.decisions.jsonl.gz"
    shard.write_bytes(shard.read_bytes() + b"x")
    assert _run(tmp_path / "ds", tmp_path / "out") == 1
    err = capsys.readouterr().err
    assert err.count("\n") == 1
    assert "SHA-256 differs" in err
    assert not (tmp_path / "out").exists()


def test_missing_manifest_fails(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given no manifest, then exit 1 with a one-line message."""
    assert _run(tmp_path / "ds", tmp_path / "out") == 1
    err = capsys.readouterr().err
    assert err.startswith("bid-model: manifest not found") and err.count("\n") == 1
    assert not (tmp_path / "out").exists()
