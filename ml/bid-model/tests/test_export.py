from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from bid_model import export as export_module
from bid_model.cli import main
from bid_model.export import export_model, validate_model, walk_tree
from bid_model.features import FEATURE_NAMES
from bid_model.io import BidModelError
from bid_model.train import train
from tests.helpers import REPO_ROOT, write_features

SMOKE_DIR = REPO_ROOT / "tests" / "fixtures" / "smoke"


def _trained(tmp_path: Path, n_games: int = 2000) -> Path:
    write_features(tmp_path / "f", n_games=n_games)
    train(tmp_path / "f", tmp_path / "m", smoke=True, runs=["r"])
    return tmp_path / "m"


def test_export_writes_a_valid_model_and_fixture(tmp_path: Path) -> None:
    """Given a trained model, when exporting, then §7.6 holds and the check passes."""
    model_dir = _trained(tmp_path)
    out, fixture = tmp_path / "x.json", tmp_path / "p.json"
    checked = export_model(model_dir, out, fixture, smoke=True)
    model = json.loads(out.read_text())
    validate_model(model)
    assert list(model) == [
        "model_version",
        "features_version",
        "feature_names",
        "tree",
        "calibration",
        "trained_on",
        "metrics",
    ]
    assert list(model["tree"]) == ["feature", "threshold", "left", "right", "value"]
    data = json.loads(fixture.read_text())
    assert data["features_version"] == 1
    assert len(data["rows"]) == min(200, checked)
    assert len(data["rows"][0]["features"]) == len(FEATURE_NAMES)


def test_tampered_threshold_exits_1_and_leaves_no_output(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """Given a threshold edited in memory, when exporting, then exit 1, no files."""
    model_dir = _trained(tmp_path)
    original = export_module.dump_model

    def tampered(model: dict[str, Any]) -> str:
        copy = json.loads(json.dumps(model))
        root = copy["tree"]["feature"][0]
        assert root >= 0
        copy["tree"]["threshold"][0] += 1000.0
        return original(copy)

    monkeypatch.setattr(export_module, "dump_model", tampered)
    out, fixture = tmp_path / "x.json", tmp_path / "p.json"
    code = main(
        ["export", "--model", str(model_dir), "--out", str(out)]
        + ["--fixture", str(fixture), "--smoke"]
    )
    err = capsys.readouterr().err
    assert code == 1
    assert err.startswith("bid-model: self-check failed") and err.count("\n") == 1
    assert not out.exists() and not fixture.exists()


def test_export_refuses_a_model_that_failed_the_threshold(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given the FR-1544 marker, when exporting, then exit 1 with one line."""
    write_features(tmp_path / "f", n_games=3000, noise=True)
    assert (
        main(
            ["train", "--features", str(tmp_path / "f"), "--out", str(tmp_path / "m")]
            + ["--run-id", "r"]
        )
        == 1
    )
    capsys.readouterr()
    code = main(
        ["export", "--model", str(tmp_path / "m"), "--out", str(tmp_path / "x.json")]
        + ["--fixture", str(tmp_path / "p.json")]
    )
    err = capsys.readouterr().err
    assert code == 1 and err.startswith("bid-model: refusing to export")
    assert err.count("\n") == 1 and not (tmp_path / "x.json").exists()


def test_export_needs_10000_sample_rows_without_smoke(tmp_path: Path) -> None:
    """Given a 2,000-row sample, when exporting without --smoke, then it refuses."""
    model_dir = _trained(tmp_path)
    with pytest.raises(BidModelError, match="need 10000"):
        export_model(model_dir, tmp_path / "x.json", tmp_path / "p.json")


def test_full_size_sample_passes_the_self_check(tmp_path: Path) -> None:
    """Given enough rows for a 10,000-row sample, when exporting, then it passes."""
    write_features(tmp_path / "f", n_games=30000)
    train(tmp_path / "f", tmp_path / "m", smoke=True)
    checked = export_model(tmp_path / "m", tmp_path / "x.json", tmp_path / "p.json")
    assert checked == 10_000


def test_train_and_export_twice_reproduce_identical_bytes(tmp_path: Path) -> None:
    """Given the same features, when the pipeline reruns, then bytes are identical."""
    write_features(tmp_path / "f", n_games=2000)
    for tag in ("a", "b"):
        train(tmp_path / "f", tmp_path / tag, smoke=True, runs=["r"])
        export_model(
            tmp_path / tag,
            tmp_path / f"{tag}.json",
            tmp_path / f"{tag}-p.json",
            smoke=True,
        )
    assert (tmp_path / "a.json").read_bytes() == (tmp_path / "b.json").read_bytes()
    assert (tmp_path / "a-p.json").read_bytes() == (tmp_path / "b-p.json").read_bytes()


def test_validate_rejects_a_missing_field_and_a_wrong_features_version(
    tmp_path: Path,
) -> None:
    """Given a model missing a field or with another features_version, then error."""
    model = json.loads((_trained(tmp_path) / "model.json").read_text())
    with pytest.raises(BidModelError, match="missing field tree"):
        validate_model({k: v for k, v in model.items() if k != "tree"})
    with pytest.raises(BidModelError, match="features_version"):
        validate_model({**model, "features_version": 2})


def test_committed_smoke_pair_is_valid_and_matches_the_walker() -> None:
    """Given the committed smoke pair, then it validates and the walk matches."""
    model = json.loads((SMOKE_DIR / "bid-tree-smoke.json").read_text())
    fixture = json.loads((SMOKE_DIR / "bid-tree-predictions.json").read_text())
    validate_model(model)
    assert fixture["features_version"] == model["features_version"]
    assert len(fixture["rows"]) == 200
    x = np.array([r["features"] for r in fixture["rows"]], dtype=np.float64)
    expected = np.array([r["prediction"] for r in fixture["rows"]])
    assert float(np.max(np.abs(walk_tree(model, x) - expected))) <= 1e-9
