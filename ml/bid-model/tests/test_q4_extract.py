from __future__ import annotations

from pathlib import Path

import polars as pl
import pytest

from bid_model.cli import main
from bid_model.features import BidInput
from bid_model.features_v3 import (
    FEATURE_NAMES_V3,
    bid_candidate_features_v3,
    bid_features_v3,
)
from tests.helpers import q_row, write_run


def _extract(datasets: Path, out: Path, *extra: str) -> int:
    argv = ["q4-extract", "--run-id", "r", "--datasets", str(datasets)]
    return main([*argv, "--out", str(out), "--fraction", "1", *extra])


def _read(out: Path) -> pl.DataFrame:
    return pl.concat([pl.read_parquet(f) for f in sorted(out.glob("*.parquet"))])


def test_extract_row_matches_the_v3_features_and_targets(tmp_path: Path) -> None:
    """Given a to-bid row, when extracted, then 49 features and targets are exact."""
    write_run(tmp_path / "ds", "r", [[q_row(1, seat=2, bid=2, tricks=2)]])
    assert _extract(tmp_path / "ds", tmp_path / "out") == 0
    row = _read(tmp_path / "out").row(0, named=True)
    inp = BidInput(4, 3, 0, 2, "5H", ["AH", "KS", "2D"], [None, 1, None, None])
    x = bid_features_v3(inp)
    expected = [*x, *bid_candidate_features_v3(x, 2)]
    assert len(expected) == 49
    assert [row[n] for n in FEATURE_NAMES_V3] == pytest.approx(expected)
    assert (row["game_id"], row["seat"]) == ("g-1", 2)
    assert (row["hand_tricks_won"], row["hand_points"], row["made"]) == (2, 12, 1)
    assert row["bid"] == 2


def test_made_is_false_when_tricks_differ_from_the_bid(tmp_path: Path) -> None:
    """Given tricks 1 and bid 2, then made is 0 and the points are the tricks."""
    write_run(tmp_path / "ds", "r", [[q_row(1, bid=2, tricks=1)]])
    assert _extract(tmp_path / "ds", tmp_path / "out") == 0
    row = _read(tmp_path / "out").row(0, named=True)
    assert (row["made"], row["hand_points"]) == (0, 1)


def test_extract_ignores_hidden_columns(tmp_path: Path) -> None:
    """VC-1820: hidden_* columns replaced with garbage give identical feature files."""
    rows_a = [[q_row(i, hidden=[["9C", "9D", "9S"]]) for i in range(8)]]
    rows_b = [[q_row(i, hidden="garbage 123") for i in range(8)]]
    rows_c = [[q_row(i) for i in range(8)]]
    for name, rows in (("a", rows_a), ("b", rows_b), ("c", rows_c)):
        write_run(tmp_path / name, "r", rows)
        assert _extract(tmp_path / name, tmp_path / f"o{name}") == 0
    parts = [(tmp_path / f"o{n}/r-00000.parquet").read_bytes() for n in "abc"]
    assert parts[0] == parts[1] == parts[2]


def test_extract_keeps_only_to_bid_rows_and_is_deterministic(tmp_path: Path) -> None:
    """Given natural rows, they are dropped; the fraction sample is seeded."""
    rows = [q_row(i) for i in range(400)]
    rows += [q_row(900, play_mode="natural")]
    write_run(tmp_path / "ds", "r", [rows])
    for name, seed in (("a", "1"), ("b", "1"), ("c", "2")):
        assert (
            _extract(
                tmp_path / "ds", tmp_path / name, "--fraction", "0.5", "--seed", seed
            )
            == 0
        )
    part = {n: (tmp_path / n / "r-00000.parquet").read_bytes() for n in "abc"}
    assert part["a"] == part["b"] != part["c"]
    frame = _read(tmp_path / "a")
    assert 120 < frame.height < 280
    assert "g-900" not in set(frame["game_id"])


def test_extract_keeps_rows_with_null_play_mode(tmp_path: Path) -> None:
    """Regression: round-4 rows have a null play_mode and are kept."""
    rows = [q_row(i, play_mode=None) for i in range(5)]
    write_run(tmp_path / "ds", "r", [rows])
    assert _extract(tmp_path / "ds", tmp_path / "out") == 0
    assert _read(tmp_path / "out").height == 5


def test_extract_rejects_a_bad_fraction(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given --fraction 0, then exit 1 with one line."""
    write_run(tmp_path / "ds", "r", [[q_row(1)]])
    assert _extract(tmp_path / "ds", tmp_path / "o", "--fraction", "0") == 1
    assert capsys.readouterr().err.startswith("bid-model: --fraction")
