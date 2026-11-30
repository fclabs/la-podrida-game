from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import polars as pl
import pytest

from bid_model.cli import main
from bid_model.features import FEATURE_NAMES
from bid_model.io import BidModelError
from bid_model.train import calibrate, split_buckets, train
from tests.helpers import write_features


def test_tree_recovers_a_known_function_and_keeps_games_in_one_split(
    tmp_path: Path,
) -> None:
    """Given y = n_trumps, when training, then test MSE < 0.01 and splits are clean."""
    # Given
    write_features(tmp_path / "f", n_games=3000)
    # When
    result = train(tmp_path / "f", tmp_path / "o", runs=["r"])
    # Then
    assert result.test_mse < 0.01
    sample = pl.read_parquet(tmp_path / "o" / "test-sample.parquet")
    buckets = split_buckets(sample["game_id"].to_list())
    assert int(buckets.min()) >= 90
    metrics = json.loads((tmp_path / "o" / "metrics.json").read_text())
    assert sum(metrics["rows"].values()) == 12000
    assert metrics["accepted"] is True


def test_metrics_has_three_predictors_overall_and_per_cards_dealt(
    tmp_path: Path,
) -> None:
    """Given a trained run, when metrics.json is read, then FR-1542 keys exist."""
    write_features(tmp_path / "f", n_games=3000)
    train(tmp_path / "f", tmp_path / "o", runs=["r"])
    metrics = json.loads((tmp_path / "o" / "metrics.json").read_text())
    for block in (metrics["test"], *metrics["per_cards_dealt"].values()):
        for predictor in ("tree", "est_baseline", "group_mean"):
            assert set(block[predictor]) == {"mse", "mae", "hit_rate"}
    assert sorted(metrics["per_cards_dealt"]) == ["1", "2", "3", "4", "5"]


def test_same_seed_gives_identical_outputs(tmp_path: Path) -> None:
    """Given the same features and seed, when training twice, then bytes are equal."""
    write_features(tmp_path / "f", n_games=2000)
    train(tmp_path / "f", tmp_path / "a", seed=3, runs=["r"])
    train(tmp_path / "f", tmp_path / "b", seed=3, runs=["r"])
    for name in ("metrics.json", "model.json", "test-sample.parquet"):
        assert (tmp_path / "a" / name).read_bytes() == (
            tmp_path / "b" / name
        ).read_bytes()


def test_tree_not_better_than_baselines_fails_and_marks_the_model_dir(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given pure-noise labels, when training, then exit 1, marker, no model."""
    write_features(tmp_path / "f", n_games=3000, noise=True)
    code = main(
        ["train", "--features", str(tmp_path / "f"), "--out", str(tmp_path / "o")]
        + ["--run-id", "r"]
    )
    err = capsys.readouterr().err
    assert code == 1
    assert err.startswith("bid-model: tree test MSE") and err.count("\n") == 1
    assert (tmp_path / "o" / "train-failed.txt").is_file()
    assert not (tmp_path / "o" / "model.json").exists()
    assert (tmp_path / "o" / "metrics.json").is_file()


def test_smoke_relaxes_the_mse_threshold(tmp_path: Path) -> None:
    """Given noisy labels, when --smoke is used, then a model is still written."""
    write_features(tmp_path / "f", n_games=3000, noise=True)
    result = train(tmp_path / "f", tmp_path / "o", smoke=True)
    assert not result.accepted
    assert (tmp_path / "o" / "model.json").is_file()
    assert not (tmp_path / "o" / "train-failed.txt").exists()


def test_calibration_shifts_an_under_predicting_tree_and_skips_small_groups() -> None:
    """Given pred biased low for cards 5, when calibrating, then delta > 0 helps."""
    rng = np.random.default_rng(0)
    y5 = rng.integers(0, 6, 1000).astype(np.float64)
    pred5 = y5 - 0.4 + rng.uniform(-0.3, 0.3, 1000)
    y3 = rng.integers(0, 4, 100).astype(np.float64)  # fewer than 500 rows
    pred = np.concatenate([pred5, y3 - 0.4])
    cards = np.concatenate([np.full(1000, 5), np.full(100, 3)])
    y = np.concatenate([y5, y3])
    table = calibrate(pred, cards, y, [3, 5, 7])
    assert table["5"] > 0
    assert table["3"] == 0.0 and table["7"] == 0.0
    plain = np.mean(np.clip(np.floor(pred5 + 0.5), 0, 5) == y5)
    tuned = np.mean(np.clip(np.floor(pred5 + table["5"] + 0.5), 0, 5) == y5)
    assert tuned >= plain


def test_split_shares_on_10000_distinct_games() -> None:
    """Given 10,000 game ids, when bucketed, then 80/10/10 within one point."""
    buckets = split_buckets([f"g-{i}" for i in range(10_000)])
    assert abs(float(np.mean(buckets < 80)) - 0.8) < 0.01
    assert abs(float(np.mean((buckets >= 80) & (buckets < 90))) - 0.1) < 0.01
    assert abs(float(np.mean(buckets >= 90)) - 0.1) < 0.01


def test_trains_only_on_natural_rows(tmp_path: Path) -> None:
    """Given a bidplay directory next to natural, when training, then it is unused."""
    n = write_features(tmp_path / "f", n_games=1000)
    bidplay = tmp_path / "f" / "bidplay"
    bidplay.mkdir()
    frame = pl.read_parquet(tmp_path / "f" / "natural" / "part-00000.parquet")
    frame.with_columns(pl.lit("to-bid").alias("play_mode")).write_parquet(
        bidplay / "x.parquet"
    )
    train(tmp_path / "f", tmp_path / "o", smoke=True)
    metrics = json.loads((tmp_path / "o" / "metrics.json").read_text())
    assert sum(metrics["rows"].values()) == n


def test_no_cell_under_the_size_cap_fails(tmp_path: Path) -> None:
    """Given a cap no tree fits, when training, then BidModelError names it."""
    write_features(tmp_path / "f", n_games=1000)
    with pytest.raises(BidModelError, match="no grid cell fits"):
        train(tmp_path / "f", tmp_path / "o", grid=[(64, 20)], max_json_bytes=100)


def test_model_records_runs_and_versions(tmp_path: Path) -> None:
    """Given --run-id values, when training, then trained_on lists them."""
    write_features(tmp_path / "f", n_games=1000)
    train(tmp_path / "f", tmp_path / "o", seed=5, runs=["a", "b"], smoke=True)
    model = json.loads((tmp_path / "o" / "model.json").read_text())
    assert model["trained_on"]["runs"] == ["a", "b"]
    assert model["trained_on"]["seed"] == 5
    assert model["trained_on"]["rows"] == 4000
    assert model["feature_names"] == list(FEATURE_NAMES)


def test_cli_train_requires_run_id_unless_smoke(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given no --run-id, when train runs without --smoke, then exit 1, one line."""
    write_features(tmp_path / "f", n_games=100)
    args = ["train", "--features", str(tmp_path / "f"), "--out", str(tmp_path / "o")]
    assert main(args) == 1
    assert capsys.readouterr().err.count("\n") == 1
    assert main([*args, "--smoke"]) == 0
