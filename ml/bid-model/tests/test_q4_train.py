from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from bid_model.cli import main
from bid_model.features import fnv1a32
from bid_model.features_v3 import FEATURE_NAMES_V3
from bid_model.io import BidModelError
from bid_model.q4_model import (
    GRID_SMALL,
    HeadFit,
    calibration,
    select_pair,
    train_q4,
)
from bid_model.q_model import _split
from tests.helpers import REPO_ROOT, constant_q_model, write_q4_features

PROJECT = Path(__file__).resolve().parents[1]
RUNS = ["s1", "s2"]


@pytest.fixture(scope="module")
def features(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("q4") / "features"
    write_q4_features(path, n_games=2500)
    return path


def _train(features: Path, out: Path, **kw: Any) -> Any:
    lines: list[str] = []
    kw.setdefault("v3_model", constant_q_model(1.5))
    result = train_q4(features, out, RUNS, grid=GRID_SMALL, echo=lines.append, **kw)
    return result, lines


# ------------------------------------------------------------------ split (VC-1808)
def test_split_equals_fnv1a32_mod_100_and_ignores_other_games() -> None:
    """Given 1,000 ids, then the bucket is fnv1a32(id) % 100 whatever the others are."""
    ids = [f"game-{i}" for i in range(1000)]
    expected = [fnv1a32(g) % 100 for g in ids]
    assert _split(ids).tolist() == expected
    digest = hashlib.sha256(",".join(map(str, expected)).encode()).hexdigest()
    assert digest == "88a6f6e388f19d900a55aa954cfac8a8639bbab6e1e5dde7006bc65256d9f0c1"
    # one game's rows change (repeated, dropped): every other game keeps its bucket
    changed = [g for g in ids if g != "game-17"] + ["game-17"] * 5
    other = dict(zip(changed, _split(changed).tolist(), strict=True))
    assert all(other[g] == b for g, b in zip(ids, expected, strict=True))


def test_training_row_counts_follow_the_game_split(
    features: Path, tmp_path: Path
) -> None:
    """Given the rows, then q4-metrics.json counts equal the counts of the fnv split."""
    _train(features, tmp_path / "o")
    import polars as pl

    ids = pl.read_parquet(features / "part-00000.parquet")["game_id"].to_list()
    bucket = _split(ids)
    rows = json.loads((tmp_path / "o/q4-metrics.json").read_text())["rows"]
    assert rows == {
        "train": int((bucket < 80).sum()),
        "validation": int(((bucket >= 80) & (bucket < 90)).sum()),
        "test": int((bucket >= 90).sum()),
    }


# ------------------------------------------------------------------ selection (VC-1807)
def _fit(val: float, nbytes: int, tag: int) -> HeadFit:
    head = {"base_score": float(tag), "trees": [{"pad": "x" * nbytes}]}
    return HeadFit((tag, 1, 0.1), val, head, np.zeros(1))


def test_select_pair_lowest_score_among_the_pairs_that_fit() -> None:
    """Given heads with sizes and losses, then the best pair under the cap wins."""
    t = [_fit(1.0, 100, 0), _fit(0.5, 5000, 1)]
    m = [_fit(0.4, 100, 0), _fit(0.1, 5000, 1)]
    fixed = 50
    all_pairs, best = select_pair(t, m, fixed, 10**9)
    assert best is not None and (best.t, best.m) == (1, 1)
    capped_pairs, capped = select_pair(t, m, fixed, 400)
    assert [p.fits for p in capped_pairs] == [True, False, False, False]
    assert capped is not None and (capped.t, capped.m) == (0, 0)
    assert len(all_pairs) == 4
    assert select_pair(t, m, fixed, 10)[1] is None


def test_select_pair_ties_go_to_the_smaller_file() -> None:
    """Given equal scores, then the smaller file wins, then the earlier cell."""
    t = [_fit(0.5, 3000, 0), _fit(0.5, 100, 1)]
    m = [_fit(0.25, 100, 0)]
    _, best = select_pair(t, m, 10, 10**9)
    assert best is not None and (best.t, best.m) == (1, 0)
    _, tie = select_pair([_fit(0.5, 100, 0), _fit(0.5, 100, 1)], m, 10, 10**9)
    assert tie is not None and (tie.t, tie.m) == (0, 0)


def test_lowered_cap_selects_the_lowest_score_among_pairs_that_fit(
    features: Path, tmp_path: Path
) -> None:
    """Given a cap at the median pair size, some pairs fit and the winner is optimal."""
    full, _ = _train(features, tmp_path / "a")
    assert len(full.pairs) == 64
    sizes = sorted(p.total_bytes for p in full.pairs)
    cap = sizes[len(sizes) // 2]
    capped, lines = _train(features, tmp_path / "b", max_bytes=cap)
    fitting = [p for p in capped.pairs if p.fits]
    assert 0 < len(fitting) < len(capped.pairs)
    best = min(fitting, key=lambda p: (p.score, p.total_bytes))
    assert capped.json_bytes == best.total_bytes <= cap
    assert (tmp_path / "b/q4-model.json").stat().st_size == capped.json_bytes
    assert any(f"{len(fitting)} of 64 pairs fit" in s for s in lines)


def test_no_pair_fits_exits_1_with_marker_and_no_model(
    features: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given an impossible cap, then exit 1, train-failed.txt, no q4-model.json."""
    stub = tmp_path / "v3.json"
    stub.write_text(json.dumps(constant_q_model(1.5)))
    code = main([
        "q4-train", "--features", str(features), "--out", str(tmp_path / "o"),
        "--run-id", "r", "--grid-small", "--max-bytes", "100", "--v3-model", str(stub),
    ])  # fmt: skip
    assert code == 1
    assert (
        (tmp_path / "o/train-failed.txt").read_text().startswith("no (T, M) pair fits")
    )
    assert not (tmp_path / "o/q4-model.json").exists()
    assert "no (T, M) pair fits" in capsys.readouterr().err


def test_two_runs_write_byte_identical_models(features: Path, tmp_path: Path) -> None:
    """VC-1807: same features and seed, OMP_NUM_THREADS=1, identical model bytes."""
    stub = tmp_path / "v3.json"
    stub.write_text(json.dumps(constant_q_model(1.5)))
    env = {**os.environ, "OMP_NUM_THREADS": "1", "PYTHONPATH": str(PROJECT / "src")}
    for name in ("a", "b"):
        run = subprocess.run(
            [
                sys.executable,
                "-m",
                "bid_model.cli",
                "q4-train",
                "--features",
                str(features),
                "--out",
                str(tmp_path / name),
                "--run-id",
                "r",
                "--grid-small",
                "--seed",
                "3",
                "--v3-model",
                str(stub),
            ],
            cwd=PROJECT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert run.returncode == 0, run.stderr
    a = (tmp_path / "a/q4-model.json").read_bytes()
    assert a == (tmp_path / "b/q4-model.json").read_bytes()
    assert len(a) > 0


# ------------------------------------------------------------------ gate (VC-1809/1810)
def test_candidate_replaced_by_v3_predictions_fails_the_gate(
    features: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given the candidate equal to v3, then exit 1, no q4-model.json."""
    v3 = constant_q_model(1.5)
    with pytest.raises(BidModelError, match="offline gate failed"):
        _train(
            features, tmp_path / "o", v3_model=v3,
            candidate_override=lambda x: np.full(x.shape[0], 1.5),
        )  # fmt: skip
    assert not (tmp_path / "o/q4-model.json").exists()
    assert (tmp_path / "o/train-failed.txt").exists()
    # and the same through the command: a v3 model better than any v4 head can be
    stub = tmp_path / "v3.json"
    stub.write_text(json.dumps(_oracle_v3()))
    code = main([
        "q4-train", "--features", str(features), "--out", str(tmp_path / "p"),
        "--run-id", "r", "--grid-small", "--v3-model", str(stub),
    ])  # fmt: skip
    assert code == 1
    assert not (tmp_path / "p/q4-model.json").exists()
    assert "offline gate failed" in capsys.readouterr().err


def _oracle_v3() -> dict[str, Any]:
    """A v3-shaped model that knows the synthetic points exactly (cannot be beaten)."""
    from bid_model.q_model import INPUT_NAMES

    f_est = INPUT_NAMES.index("bid_minus_est")
    f_trump = INPUT_NAMES.index("n_trumps")
    trees = [
        {"feature": [f_trump, -2, -2], "threshold": [lvl + 0.5, 0.0, 0.0],
         "left": [1, -1, -1], "right": [2, -1, -1], "value": [0.0, 0.0, 1.0]}
        for lvl in (0, 1, 2)
    ]  # fmt: skip
    # bid_minus_est is 0 or 1: made (+10) only when it is <= 0.5
    trees.append({"feature": [f_est, -2, -2], "threshold": [0.5, 0.0, 0.0],
                  "left": [1, -1, -1], "right": [2, -1, -1],
                  "value": [0.0, 10.0, 0.0]})  # fmt: skip
    return {"base_score": 0.0, "trees": trees}


def test_oracle_v3_stub_is_exact(features: Path) -> None:
    """The oracle helper reproduces the synthetic points exactly."""
    import polars as pl

    from bid_model.q4_model import _walk_many
    from bid_model.q_model import INPUT_NAMES

    frame = pl.read_parquet(features / "part-00000.parquet").head(500)
    pred = _walk_many(_oracle_v3(), frame.select(INPUT_NAMES).to_numpy())
    assert np.abs(pred - frame["hand_points"].to_numpy()).max() < 1e-12


def test_v4_beats_v3_prints_both_mses_and_writes_the_model(
    features: Path, tmp_path: Path
) -> None:
    """Given a dataset where v4 can win, MSE(v4) < MSE(v3) is printed, file written."""
    result, lines = _train(features, tmp_path / "o")
    assert result.test_mse_v4 < result.test_mse_v3
    text = "\n".join(lines)
    assert re.search(r"gate \(a\).*: (\d+\.\d+)", text)
    assert re.search(r"gate \(b\).*: (\d+\.\d+)", text)
    assert (tmp_path / "o/q4-model.json").exists()
    assert not (tmp_path / "o/train-failed.txt").exists()


def test_calibration_table_has_ten_rows_and_marks_large_deciles(
    features: Path, tmp_path: Path
) -> None:
    """VC-1810: ten decile rows with predicted, observed, rows and gap."""
    _, lines = _train(features, tmp_path / "o")
    deciles = [s for s in lines if s.startswith("  decile")]
    assert len(deciles) == 10
    assert all(
        re.search(r"predicted [\d.]+  observed [\d.]+  rows +\d+  gap [\d.]+", s)
        for s in deciles
    )
    rng = np.random.default_rng(1)
    pred = rng.random(20_000)
    table = calibration(pred, (rng.random(20_000) < pred).astype(float))
    assert [row[2] for row in table] == [2000] * 10
    assert all(row[3] < 0.05 and row[3] == abs(row[0] - row[1]) for row in table)
    assert table[0][0] < table[-1][0]


# ------------------------------------------------------------------ variants (VC-1816)
def test_report_variants_prints_a_b_c_and_c_equals_the_gate_number(
    features: Path, tmp_path: Path
) -> None:
    """Given --report-variants, then A, B, C are printed and C equals gate (a)."""
    result, lines = _train(features, tmp_path / "o", report_variants=True)
    text = "\n".join(lines)
    found = {k: re.search(rf"variant {k} .*: (\d+\.\d+)$", text, re.M) for k in "ABC"}
    assert all(found.values())
    gate_a = re.search(r"gate \(a\).*: (\d+\.\d+)", text)
    assert gate_a is not None and found["C"] is not None
    assert found["C"].group(1) == gate_a.group(1)
    assert result.variants["C"] == result.test_mse_v4
    assert result.variants["A"] > 0 and result.variants["B"] > 0


def test_variants_are_not_printed_by_default(features: Path, tmp_path: Path) -> None:
    """Given no flag, then no variant line is printed."""
    _, lines = _train(features, tmp_path / "o")
    assert not any(s.startswith("variant") for s in lines)


# ------------------------------------------------------------------ file shape
def test_model_json_has_the_shape_the_typescript_parser_expects(
    features: Path, tmp_path: Path
) -> None:
    """The file matches parseBidQ4Model and the keys of the TS synthetic builder."""
    _train(features, tmp_path / "o", play_policy="plan-play-v1")
    model = json.loads((tmp_path / "o/q4-model.json").read_text())
    builder = (REPO_ROOT / "tests/unit/support/q4-synthetic-model.ts").read_text()
    top = [
        "schema",
        "features_version",
        "play_policy",
        "trained_on",
        "heads",
        "feature_names",
    ]
    assert list(model) == top
    assert all(
        re.search(rf"\b{k}\b", builder) for k in (*top, "tricks", "made", "base_score")
    )
    assert (model["schema"], model["features_version"]) == ("bid-q4", 3)
    assert model["play_policy"] == "plan-play-v1"
    assert model["trained_on"] == RUNS
    assert (
        model["feature_names"] == list(FEATURE_NAMES_V3) and len(FEATURE_NAMES_V3) == 49
    )
    assert sorted(model["heads"]) == ["made", "tricks"]
    for head in model["heads"].values():
        assert list(head) == ["base_score", "trees"] and len(head["trees"]) > 0
        for tree in head["trees"]:
            assert list(tree) == ["feature", "threshold", "left", "right", "value"]
            n = len(tree["feature"])
            assert all(len(tree[k]) == n for k in tree)
            for i in range(n):
                if tree["feature"][i] == -2:
                    assert (tree["left"][i], tree["right"][i]) == (-1, -1)
                else:
                    assert 0 <= tree["feature"][i] < 49
                    assert 0 <= tree["left"][i] < n and 0 <= tree["right"][i] < n
                    t = tree["threshold"][i]
                    assert float(np.float32(t)) == t
