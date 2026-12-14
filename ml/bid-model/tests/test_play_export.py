"""``play-export`` (spec 20 FR-2022; VC-2008, VC-2009 partial)."""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from bid_model import play_export
from bid_model.cli import DEFAULT_PLAY_FEATURES_FIXTURE, DEFAULT_PLAY_FIXTURE, main
from bid_model.io import BidModelError
from bid_model.play_export import MODEL_FILES, export_play
from bid_model.play_extract import extract_plays
from bid_model.play_features import (
    PLAY_FEATURE_NAMES,
    PlayInput,
    play_features,
)
from bid_model.play_model import MODEL_NAMES, REPORT_FILE, train_play
from bid_model.q4_model import _walk_many
from tests.helpers import REPO_ROOT
from tests.test_play_extract import make_run

FIXTURES = REPO_ROOT / "tests" / "fixtures"
SYNTHETIC = {n: FIXTURES / f"play-synthetic-model-{n}.json" for n in MODEL_NAMES}
SYNTHETIC_PREDICTIONS = FIXTURES / "play-synthetic-predictions.json"
SYNTHETIC_FEATURES = FIXTURES / "play-synthetic-features.json"
MAX_BYTES = 1_500_000
RANKS = [*"23456789", "10", "J", "Q", "K", "A"]
DECK = [f"{r}{s}" for s in "CDHS" for r in RANKS]


def decision_row(
    rng: random.Random, game: str, hand: int, step: int, n: int, trump: bool
) -> dict[str, Any]:
    """A valid mid-hand decision of ``n`` players (some cards already in the trick)."""
    cards = rng.sample(DECK, 12)
    dealer = rng.randrange(n)
    dealt = rng.randint(3, 5)
    k = rng.randrange(n)  # cards already in the current trick
    trick: list[dict[str, Any]] = [
        {"seat": (dealer + 1 + i) % n, "card": cards[i]} for i in range(k)
    ]
    hand_cards = cards[k : k + dealt]
    led = trick[0]["card"][-1] if trick else None
    follow = [c for c in hand_cards if c[-1] == led]
    legal = follow if len(follow) >= 2 else hand_cards
    chosen = rng.choice(legal)
    rank = RANKS.index(chosen[:-1])
    return {
        "game_id": game,
        "hand_index": hand,
        "step": step,
        "seat": (dealer + 1 + k) % n,
        "decision_type": "play",
        "cards_dealt": dealt,
        "dealer": dealer,
        "trump_card": cards[11] if trump else None,
        "your_hand": hand_cards,
        "bids_so_far": [rng.randint(0, 3) for _ in range(n)],
        "tricks_won_so_far": [0] * n,
        "current_trick": trick,
        "cards_played_this_hand": [t["card"] for t in trick],
        "trick_number": 0,
        "legal_move_ids": [f"play:{c}" for c in legal],
        "chosen_move_id": f"play:{chosen}",
        "hand_points": rank + rng.randint(0, 2),
    }


def synthetic_rows(players: tuple[int, ...], games: int) -> list[dict[str, Any]]:
    rng = random.Random(7)
    rows = []
    for n in players:
        for g in range(games):
            game = f"g{n}-{g}"
            step = 0
            for hand, trump, count in ((0, False, 4), (1, True, 12)):
                for _ in range(count):
                    rows.append(decision_row(rng, game, hand, step, n, trump))
                    step += 1
    return rows


def build_model(root: Path, players: tuple[int, ...], games: int) -> tuple[Path, Path]:
    """(datasets dir, model dir): a smoke-trained model on synthetic ``plays`` runs,
    one run per player count (as the real recipe)."""
    runs = [f"syn{n}" for n in players]
    for n, run in zip(players, runs, strict=True):
        rows = synthetic_rows((n,), games)
        half = len(rows) // 2
        make_run(root / "ds", run, [rows[:half], rows[half:]])
    extract_plays(runs, root / "ds", root / "feat")
    train_play(root / "feat", root / "model", runs, smoke=True, echo=lambda _: None)
    return root / "ds", root / "model"


@pytest.fixture(autouse=True)
def keep_every_test_decision(monkeypatch: pytest.MonkeyPatch) -> None:
    """The synthetic runs are small: sample every test decision, not 1 in 20."""
    monkeypatch.setattr(play_export, "SAMPLE_MODULUS", 1)


@pytest.fixture(scope="module")
def full(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    """Every player count 3..6 with enough test decisions for 10,000 fixture rows."""
    return build_model(tmp_path_factory.mktemp("pe-full"), (3, 4, 5, 6), 1000)


@pytest.fixture(scope="module")
def three(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    """Three players only, small."""
    return build_model(tmp_path_factory.mktemp("pe-three"), (3,), 300)


def command(model: Path, ds: Path, out: Path, tmp: Path, *extra: str) -> list[str]:
    return [
        "play-export",
        "--model", str(model),
        "--out-dir", str(out),
        "--datasets", str(ds),
        "--fixture", str(tmp / "pred.json"),
        "--features-fixture", str(tmp / "feat.json"),
        *extra,
    ]  # fmt: skip


def nothing_written(out: Path, tmp: Path) -> bool:
    return (
        not any(out.glob("*.json"))
        and not (tmp / "pred.json").exists()
        and not (tmp / "feat.json").exists()
    )


def test_export_writes_models_and_fixtures_and_self_checks_10000_rows(
    full: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """Given every player count and both regimes, then 10,000 rows are checked."""
    ds, model = full
    out = tmp_path / "out"
    assert main(command(model, ds, out, tmp_path)) == 0
    text = capsys.readouterr().out
    assert "checked 10000 rows OK" in text
    report = json.loads((model / REPORT_FILE).read_text())
    features = json.loads((tmp_path / "feat.json").read_text())
    assert features["rows"] >= 10_000
    assert features["feature_names"] == list(PLAY_FEATURE_NAMES)
    cells = {
        (d["input"]["n_players"], d["input"]["trump_suit"] is None)
        for d in features["decisions"]
    }
    assert cells == {(n, r) for n in (3, 4, 5, 6) for r in (True, False)}
    first = features["decisions"][0]
    assert set(first) == {"input", "cards"}
    assert set(first["input"]) == {
        "n_players", "cards_dealt", "dealer", "seat", "trump_suit", "your_hand",
        "bids_so_far", "tricks_won_so_far", "current_trick",
        "cards_played_this_hand", "trick_number", "legal_cards",
    }  # fmt: skip
    for name in MODEL_NAMES:
        path = out / MODEL_FILES[name]
        doc = json.loads(path.read_text())
        assert path.stat().st_size <= MAX_BYTES
        assert path.stat().st_size <= report["models"][name]["json_bytes_estimate"]
        assert doc["features_version"] == 1
        assert doc["feature_names"] == list(PLAY_FEATURE_NAMES)
        assert doc["kind"] == "gbm-play"
        assert set(doc["trees"][0]) == {
            "feature",
            "threshold",
            "left",
            "right",
            "value",
        }
    pred = json.loads((tmp_path / "pred.json").read_text())
    assert len(pred["cases"]) == 300
    case = pred["cases"][0]
    assert set(case) == {"input", "legal_cards", "regime", "predictions", "chosen"}
    assert set(case["predictions"]) == set(MODEL_NAMES)
    assert all(len(v) == len(case["legal_cards"]) for v in case["predictions"].values())


def test_parity_rows_recompute_and_predictions_match_the_exported_trees(
    full: tuple[Path, Path], tmp_path: Path
) -> None:
    """Fixture vectors equal play_features; predictions equal the exported walk."""
    ds, model = full
    out = tmp_path / "out"
    assert main(command(model, ds, out, tmp_path)) == 0
    features = json.loads((tmp_path / "feat.json").read_text())
    for dec in features["decisions"][::25]:
        inp = PlayInput.from_mapping(dec["input"])
        for card in dec["cards"]:
            got = play_features(inp, card["card"])
            assert np.allclose(got, card["features"], atol=1e-9, rtol=0)
        assert [c["card"] for c in dec["cards"]] == dec["input"]["legal_cards"]
    docs = {n: json.loads((out / MODEL_FILES[n]).read_text()) for n in MODEL_NAMES}
    for case in json.loads((tmp_path / "pred.json").read_text())["cases"]:
        inp = PlayInput.from_mapping(case["input"])
        x = np.array(
            [play_features(inp, c) for c in case["legal_cards"]], dtype=np.float32
        )
        for n in MODEL_NAMES:
            walked = _walk_many(docs[n], x.astype(np.float64))
            assert np.allclose(walked, case["predictions"][n], atol=1e-9, rtol=0)
        own = "notrump" if case["regime"] == "no_trump" else "trump"
        best = int(np.argmax(case["predictions"][own]))
        assert case["chosen"]["split"] == case["legal_cards"][best]


def test_mse_equal_to_baseline_refuses_and_writes_nothing(
    three: tuple[Path, Path],
    full: tuple[Path, Path],
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    """VC-2008: a model whose test MSE equals its baseline: exit 1, no file."""
    ds, model = full
    broken = tmp_path / "model"
    broken.mkdir()
    for f in model.iterdir():
        (broken / f.name).write_bytes(f.read_bytes())
    report = json.loads((broken / REPORT_FILE).read_text())
    report["models"]["notrump"]["test_mse"] = report["models"]["notrump"][
        "baseline_test_mse"
    ]
    (broken / REPORT_FILE).write_text(json.dumps(report))
    out = tmp_path / "out"
    assert main(command(broken, ds, out, tmp_path)) == 1
    assert "not below its state-only baseline" in capsys.readouterr().err
    assert nothing_written(out, tmp_path)
    # --smoke skips the refusal
    assert main(command(broken, ds, out, tmp_path, "--smoke")) == 0
    assert len(list(out.glob("*.json"))) == 3


def test_corrupted_tree_fails_the_self_check_and_writes_nothing(
    full: tuple[Path, Path], three: tuple[Path, Path], tmp_path: Path
) -> None:
    """VC-2008: a corrupted tree: the self-check fails (also under smoke), no file."""
    for ds, model in (full, three):
        out = tmp_path / "out"

        def corrupt(name: str, doc: dict[str, Any]) -> None:
            if name == "single":
                tree = doc["trees"][0]
                tree["value"] = [v + 1.0 for v in tree["value"]]

        with pytest.raises(BidModelError, match="differ from scikit-learn"):
            export_play(
                model, out, tmp_path / "pred.json", tmp_path / "feat.json", ds,
                smoke=ds != full[0], doc_hook=corrupt, echo=lambda _: None,
            )  # fmt: skip
        assert nothing_written(out, tmp_path)


def test_smoke_export_exits_0_and_skips_the_coverage_rules(
    three: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """VC-2008: a normal smoke export exits 0; without --smoke the coverage refuses."""
    ds, model = three
    out = tmp_path / "out"
    assert main(command(model, ds, out, tmp_path)) == 1
    assert "do not cover every player count" in capsys.readouterr().err
    assert nothing_written(out, tmp_path)
    assert main(command(model, ds, out, tmp_path, "--smoke")) == 0
    assert "checked" in capsys.readouterr().out
    assert len(list(out.glob("*.json"))) == 3


def test_too_few_rows_refuse_without_smoke(
    tmp_path: Path, full: tuple[Path, Path]
) -> None:
    """Fewer than 10,000 rows (every cell present): refused, nothing written."""
    ds, model = full
    out = tmp_path / "out"
    with pytest.raises(BidModelError, match="at least 10000"):
        export_play(
            model, out, tmp_path / "pred.json", tmp_path / "feat.json", ds,
            rows_per_cell=200, echo=lambda _: None,
        )  # fmt: skip
    assert nothing_written(out, tmp_path)


def test_smoke_requires_explicit_fixture_paths_and_never_the_committed_ones(
    three: tuple[Path, Path], tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    """R-031: --smoke without both fixture paths or with a committed one is refused."""
    ds, model = three
    base = ["play-export", "--model", str(model), "--out-dir", str(tmp_path / "o"),
            "--datasets", str(ds), "--smoke"]  # fmt: skip
    assert main(base) == 1
    assert "needs --fixture and --features-fixture" in capsys.readouterr().err
    only_one = [*base, "--fixture", str(tmp_path / "p.json")]
    assert main(only_one) == 1
    committed = [*base, "--fixture", str(DEFAULT_PLAY_FIXTURE),
                 "--features-fixture", str(tmp_path / "f.json")]  # fmt: skip
    assert main(committed) == 1
    committed2 = [*base, "--fixture", str(tmp_path / "p.json"),
                  "--features-fixture", str(DEFAULT_PLAY_FEATURES_FIXTURE)]  # fmt: skip
    assert main(committed2) == 1
    assert "must not write the committed fixture" in capsys.readouterr().err
    assert not (tmp_path / "o").exists()


def test_runs_default_to_the_report_and_a_smoke_report_needs_run_ids(
    three: tuple[Path, Path], tmp_path: Path
) -> None:
    """A report with no runs and no --run-id is refused; --run-id overrides."""
    ds, model = three
    bare = tmp_path / "bare"
    bare.mkdir()
    for f in model.iterdir():
        (bare / f.name).write_bytes(f.read_bytes())
    report = json.loads((bare / REPORT_FILE).read_text())
    report["run_ids"] = []
    (bare / REPORT_FILE).write_text(json.dumps(report))
    argv = command(bare, ds, tmp_path / "out", tmp_path, "--smoke")
    assert main(argv) == 1
    assert nothing_written(tmp_path / "out", tmp_path)
    assert main([*argv, "--run-id", "syn3"]) == 0


def test_committed_synthetic_fixtures_are_consistent_with_each_other() -> None:
    """VC-2009 (partial): sizes, names, and walk == predictions == recomputed features.

    The files come from a smoke export of the 20-game recipe (CONTEXT.md section 12 has
    the command); this test needs no training data.
    """
    docs = {n: json.loads(p.read_text()) for n, p in SYNTHETIC.items()}
    for name, path in SYNTHETIC.items():
        assert path.stat().st_size <= MAX_BYTES
        doc = docs[name]
        assert doc["features_version"] == 1
        assert doc["feature_names"] == list(PLAY_FEATURE_NAMES)
        assert doc["model"] == name
    features = json.loads(SYNTHETIC_FEATURES.read_text())
    assert features["feature_names"] == list(PLAY_FEATURE_NAMES)
    assert features["rows"] == sum(len(d["cards"]) for d in features["decisions"])
    assert features["rows"] >= 1000
    for dec in features["decisions"][::7]:
        inp = PlayInput.from_mapping(dec["input"])
        for card in dec["cards"]:
            got = play_features(inp, card["card"])
            assert np.allclose(got, card["features"], atol=1e-9, rtol=0)
    pred = json.loads(SYNTHETIC_PREDICTIONS.read_text())
    assert len(pred["cases"]) >= 100
    regimes = {c["regime"] for c in pred["cases"]}
    assert regimes == {"trump", "no_trump"}
    for case in pred["cases"]:
        inp = PlayInput.from_mapping(case["input"])
        x = np.array(
            [play_features(inp, c) for c in case["legal_cards"]], dtype=np.float32
        )
        for n in MODEL_NAMES:
            walked = _walk_many(docs[n], x.astype(np.float64))
            assert np.allclose(walked, case["predictions"][n], atol=1e-9, rtol=0)
        own = "notrump" if case["regime"] == "no_trump" else "trump"
        assert (
            case["chosen"]["split"]
            == case["legal_cards"][int(np.argmax(case["predictions"][own]))]
        )
        assert (
            case["chosen"]["single"]
            == case["legal_cards"][int(np.argmax(case["predictions"]["single"]))]
        )
