"""Spec 18 FR-1806 / VC-1811: ``q4-export`` and its scikit-learn reference check."""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from bid_model.cli import main
from bid_model.features import BidInput
from bid_model.features_v3 import (
    bid_candidate_features_v3,
    bid_features_v3,
)
from bid_model.q4_model import (
    GRID_SMALL,
    Q4_ESTIMATORS_FILE,
    Q4_MODEL_FILE,
    export_q4,
    train_q4,
)
from bid_model.q_model import walk_q
from tests.helpers import REPO_ROOT, constant_q_model, write_q4_features

RUNS = ["s1", "s2"]
FIXTURES = REPO_ROOT / "tests" / "fixtures"
SYNTHETIC_MODEL = FIXTURES / "bid-q4-synthetic-model.json"
SYNTHETIC_PREDICTIONS = FIXTURES / "bid-q4-synthetic-predictions.json"
WRITE_ENV = "BID_Q4_WRITE_SYNTHETIC"


@pytest.fixture(scope="module")
def trained(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    """(features dir, train output dir) of a synthetic pair with >= 10,000 test rows."""
    root = tmp_path_factory.mktemp("q4export")
    features = root / "features"
    write_q4_features(features, n_games=30000, bid_span=3, bid_low=2)
    train_q4(
        features,
        root / "model",
        RUNS,
        grid=GRID_SMALL,
        v3_model=constant_q_model(1.5),
        echo=lambda _: None,
    )
    return features, root / "model"


def _command(model_dir: Path, features: Path, out: Path, fixture: Path) -> list[str]:
    return [
        "q4-export",
        "--model", str(model_dir / Q4_MODEL_FILE),
        "--features", str(features),
        "--out", str(out),
        "--fixture", str(fixture),
    ]  # fmt: skip


def test_train_saves_estimators_and_model_json_is_unchanged(
    trained: tuple[Path, Path],
) -> None:
    """Given a trained pair, then the estimators sit next to q4-model.json."""
    _, model_dir = trained
    assert (model_dir / Q4_ESTIMATORS_FILE).is_file()
    assert (model_dir / Q4_MODEL_FILE).is_file()


def test_export_writes_both_files_and_reproduces_10000_predictions(
    trained: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given a synthetic pair, then both files are written and 10,000 rows agree."""
    features, model_dir = trained
    out, fixture = tmp_path / "bid-q-v4.json", tmp_path / "pred.json"
    assert main(_command(model_dir, features, out, fixture)) == 0
    assert "checked 10000 rows OK" in capsys.readouterr().out
    # the bundled file is the trained model, byte for byte
    assert out.read_bytes() == (model_dir / Q4_MODEL_FILE).read_bytes()
    data = json.loads(fixture.read_text())
    assert data["features_version"] == 3
    assert len(data["cases"]) == 200
    case = data["cases"][0]
    assert set(case) == {
        "input", "legal_bids", "tricks", "made_raw", "scores", "chosen"
    }  # fmt: skip
    assert len(case["tricks"]) == len(case["made_raw"]) == len(case["legal_bids"])


def test_fixture_matches_the_walker_and_chosen_bid_is_the_best_lowest(
    trained: tuple[Path, Path], tmp_path: Path
) -> None:
    """Fixture values equal walk_q on float32 rows; ties go to the lower bid."""
    features, model_dir = trained
    out, fixture = tmp_path / "m.json", tmp_path / "f.json"
    export_q4(
        model_dir / Q4_MODEL_FILE, features, out, fixture, rows=40, echo=lambda _: None
    )
    model = json.loads(out.read_text())
    for case in json.loads(fixture.read_text())["cases"]:
        x = bid_features_v3(BidInput(**case["input"]))
        for i, bid in enumerate(case["legal_bids"]):
            row = np.asarray(
                [*x, *bid_candidate_features_v3(x, bid)], dtype=np.float32
            ).astype(float)
            assert walk_q(model["heads"]["tricks"], row.tolist()) == pytest.approx(
                case["tricks"][i], abs=1e-9
            )
            assert walk_q(model["heads"]["made"], row.tolist()) == pytest.approx(
                case["made_raw"][i], abs=1e-9
            )
        top = max(case["scores"])
        assert case["chosen"] == case["legal_bids"][case["scores"].index(top)]


def test_corrupted_threshold_deletes_both_outputs_and_exits_1(
    trained: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given one corrupted threshold, then the check fails: no outputs, exit 1."""
    features, model_dir = trained
    broken = tmp_path / "broken"
    broken.mkdir()
    shutil.copy(model_dir / Q4_ESTIMATORS_FILE, broken / Q4_ESTIMATORS_FILE)
    model: dict[str, Any] = json.loads((model_dir / Q4_MODEL_FILE).read_text())
    tree = model["heads"]["tricks"]["trees"][0]
    assert tree["feature"][0] != -2
    tree["threshold"][0] = 1e9
    (broken / Q4_MODEL_FILE).write_text(json.dumps(model))
    out, fixture = tmp_path / "out.json", tmp_path / "fixture.json"
    assert main(_command(broken, features, out, fixture)) == 1
    assert not out.exists()
    assert not fixture.exists()
    assert "differs from scikit-learn" in capsys.readouterr().err


def test_missing_estimators_exit_1_without_outputs(
    trained: tuple[Path, Path], tmp_path: Path
) -> None:
    """Given no saved estimators, then export exits 1 and writes nothing."""
    features, model_dir = trained
    lonely = tmp_path / "lonely"
    lonely.mkdir()
    shutil.copy(model_dir / Q4_MODEL_FILE, lonely / Q4_MODEL_FILE)
    out, fixture = tmp_path / "out.json", tmp_path / "fixture.json"
    assert main(_command(lonely, features, out, fixture)) == 1
    assert not out.exists()
    assert not fixture.exists()


def test_committed_synthetic_pair_regenerates_and_is_self_consistent(
    trained: tuple[Path, Path], tmp_path: Path
) -> None:
    """The committed synthetic model + fixture (read by the TypeScript test).

    Set ``BID_Q4_WRITE_SYNTHETIC=1`` (and ``OMP_NUM_THREADS=1``) to regenerate them;
    otherwise the committed files are only checked for consistency with each other.
    """
    features, model_dir = trained
    if os.environ.get(WRITE_ENV):
        export_q4(
            model_dir / Q4_MODEL_FILE,
            features,
            SYNTHETIC_MODEL,
            SYNTHETIC_PREDICTIONS,
            echo=lambda _: None,
        )
    model = json.loads(SYNTHETIC_MODEL.read_text())
    data = json.loads(SYNTHETIC_PREDICTIONS.read_text())
    assert len(data["cases"]) == 200
    for case in data["cases"][:50]:
        x = bid_features_v3(BidInput(**case["input"]))
        for i, bid in enumerate(case["legal_bids"]):
            row = np.asarray(
                [*x, *bid_candidate_features_v3(x, bid)], dtype=np.float32
            ).astype(float)
            assert walk_q(model["heads"]["tricks"], row.tolist()) == pytest.approx(
                case["tricks"][i], abs=1e-9
            )
    chosen = {c["chosen"] for c in data["cases"]}
    assert len(chosen) >= 3, "the synthetic fixture should exercise several bids"
