"""``play-train`` (spec 20 FR-2021, NFR-2005; VC-2007)."""

from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import polars as pl
import pytest

from bid_model.cli import main
from bid_model.io import BidModelError
from bid_model.play_extract import OUTPUT_COLUMNS, split_of
from bid_model.play_features import PLAY_FEATURE_NAMES, state_slice
from bid_model.play_model import (
    METADATA_RESERVE_BYTES,
    MODEL_NAMES,
    REPORT_FILE,
    CellFit,
    estimate_json_bytes,
    select_cell,
    train_play,
)


def write_features(out: Path, games: int = 300, seed: int = 3) -> None:
    """Synthetic ``play-extract`` output: two Parquet files, both regimes, all splits.

    ``y`` depends on a state feature and on a candidate feature, so the full model can
    beat the state-only baseline.
    """
    rng = np.random.default_rng(seed)
    out.mkdir(parents=True)
    names = list(PLAY_FEATURE_NAMES)
    state_end = state_slice().stop
    for part in range(2):
        game_ids: list[str] = []
        regimes: list[str] = []
        for g in range(part * games // 2, (part + 1) * games // 2):
            for k in range(30):
                game_ids.append(f"g-{g}")
                regimes.append("no_trump" if k < 12 else "trump")
        n = len(game_ids)
        x = rng.integers(0, 6, size=(n, len(names))).astype(np.float64)
        x[:, names.index("no_trump")] = [r == "no_trump" for r in regimes]
        y = (
            x[:, names.index("need")]
            + 2.0 * x[:, state_end + 5]
            + rng.normal(0, 0.5, n)
        ).round()
        frame = pl.DataFrame(
            [
                pl.Series("game_id", game_ids),
                pl.Series("hand_index", np.zeros(n, dtype=np.int64)),
                pl.Series("step", np.arange(n, dtype=np.int64)),
                pl.Series("seat", np.zeros(n, dtype=np.int64)),
                pl.Series("regime", regimes),
                pl.Series("split", [split_of(g) for g in game_ids]),
                *[pl.Series(c, x[:, j]) for j, c in enumerate(names)],
                pl.Series("y", y.astype(np.int64)),
            ]
        ).select(OUTPUT_COLUMNS)
        frame.write_parquet(out / f"r-{part:05d}.parquet")


@pytest.fixture(scope="module")
def features(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("play-features") / "f"
    write_features(path)
    return path


def quiet(message: str) -> None:
    """Swallows the progress lines."""


def fit(max_iter: int, leaves: int, mse: float, size: int) -> CellFit:
    return CellFit(max_iter, leaves, mse, size)


def test_selection_respects_the_size_limit() -> None:
    """Given the best-MSE cell is too big, then the best cell that fits wins."""
    cells = [fit(200, 15, 3.0, 900), fit(200, 31, 2.0, 1600), fit(400, 15, 2.5, 1000)]
    assert select_cell(cells, 1500) == 2
    assert select_cell(cells, None) == 1  # no limit (smoke)
    assert select_cell(cells, 800) is None  # nothing fits


def test_selection_size_limit_is_inclusive() -> None:
    assert select_cell([fit(200, 15, 1.0, 1500)], 1500) == 0
    assert select_cell([fit(200, 15, 1.0, 1501)], 1500) is None


def test_selection_ties_go_to_the_smaller_file_then_the_earlier_cell() -> None:
    tied = [fit(200, 15, 2.0, 1200), fit(200, 31, 2.0, 1000), fit(400, 15, 2.0, 1000)]
    assert select_cell(tied, 1500) == 1
    assert select_cell(list(reversed(tied[:1])) + tied[1:], 1500) == 1


def test_train_uses_the_injected_size_estimator(features: Path, tmp_path: Path) -> None:
    """Given a stub that makes 400-iteration cells too big, then they are skipped."""

    def stub(est: object, name: str) -> int:
        return 2_000_000 if getattr(est, "max_iter", 0) == 400 else 1_000_000

    result = train_play(features, tmp_path / "m", ("r",), size_of=stub, echo=quiet)
    for model in result.models:
        assert model.chosen.max_iter == 200
        assert len(model.cells) == 4
        assert model.chosen.json_bytes == 1_000_000
    report = json.loads((tmp_path / "m" / REPORT_FILE).read_text())
    assert not any(
        c["fits"] for c in report["models"]["trump"]["cells"] if c["max_iter"] == 400
    )


def test_train_fails_when_no_cell_fits(features: Path, tmp_path: Path) -> None:
    with pytest.raises(BidModelError, match="no grid cell fits"):
        train_play(features, tmp_path / "m", (), size_of=lambda e, n: 2_000_000_000)


def test_smoke_cli_prints_metrics_and_writes_the_model_directory(
    features: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    out = tmp_path / "model"
    assert (
        main(["play-train", "--features", str(features), "--out", str(out), "--smoke"])
        == 0
    )
    text = capsys.readouterr().out
    assert text.count("state_only_baseline_test_mse=") == 3
    for name in MODEL_NAMES:
        assert f"play-train: {name} chosen max_iter=20 max_leaf_nodes=15" in text
        assert (out / f"{name}.joblib").is_file()
    report = json.loads((out / REPORT_FILE).read_text())
    assert report["smoke"] is True
    assert report["feature_names"] == list(PLAY_FEATURE_NAMES)
    assert report["state_feature_count"] == 13
    rows = report["models"]["single"]["rows"]
    parts = [report["models"][n]["rows"] for n in ("trump", "notrump")]
    assert all(rows[k] == sum(p[k] for p in parts) for k in rows)
    for name in MODEL_NAMES:
        m = report["models"][name]
        assert m["chosen"] == {"max_iter": 20, "max_leaf_nodes": 15}
        assert m["test_mse"] < m["baseline_test_mse"]  # the synthetic y needs the rest
        assert m["beats_baseline"] is True
        est = joblib.load(out / m["file"])
        assert est.n_features_in_ == len(PLAY_FEATURE_NAMES)
        assert est.n_iter_ == 20


def test_full_run_needs_a_run_id(
    features: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    code = main(
        ["play-train", "--features", str(features), "--out", str(tmp_path / "m")]
    )
    assert code == 1
    assert "needs --run-id" in capsys.readouterr().err
    assert not (tmp_path / "m").exists()


def test_empty_features_dir_is_an_error(tmp_path: Path) -> None:
    (tmp_path / "f").mkdir()
    with pytest.raises(BidModelError, match="no \\*.parquet"):
        train_play(tmp_path / "f", tmp_path / "m", smoke=True)


def test_smoke_training_is_reproducible(
    features: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Given the same inputs and one thread, then files and report are identical."""
    monkeypatch.setenv("OMP_NUM_THREADS", "1")
    for run in ("a", "b"):
        train_play(features, tmp_path / run, (), smoke=True, echo=quiet)
    for name in (*(f"{n}.joblib" for n in MODEL_NAMES), REPORT_FILE):
        assert (tmp_path / "a" / name).read_bytes() == (
            tmp_path / "b" / name
        ).read_bytes()


def test_size_estimate_is_the_tree_json_plus_the_reserve(
    features: Path, tmp_path: Path
) -> None:
    train_play(features, tmp_path / "m", (), smoke=True, echo=quiet)
    est = joblib.load(tmp_path / "m" / "trump.joblib")
    size = estimate_json_bytes(est, "trump")
    assert size > METADATA_RESERVE_BYTES
    report = json.loads((tmp_path / "m" / REPORT_FILE).read_text())
    assert report["models"]["trump"]["json_bytes_estimate"] == size
