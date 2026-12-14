"""Parity of the play features with TypeScript (spec 20 FR-2010) and hand-built values.

The cross-language check reads the scratch file ``.data/play-feature-seed.json``
(git-ignored, written by ``scripts/make-play-feature-seed.ts``); without it that test is
skipped. Regenerate and run::

    pnpm tsx scripts/make-play-feature-seed.ts
    cd ml/bid-model && uv run pytest tests/test_play_features.py
"""

from __future__ import annotations

import json
from dataclasses import replace
from typing import Any

import pytest

from bid_model.play_features import (
    PLAY_FEATURE_NAMES,
    PLAY_FEATURES_VERSION,
    PlayInput,
    play_features,
    state_slice,
)
from tests.helpers import REPO_ROOT

SEED = REPO_ROOT / ".data" / "play-feature-seed.json"
TOLERANCE = 1e-9
MIN_VECTORS = 10_000
_IDX = {name: i for i, name in enumerate(PLAY_FEATURE_NAMES)}


def _make(**over: Any) -> PlayInput:
    base = PlayInput(
        n_players=4,
        cards_dealt=3,
        dealer=3,
        seat=0,
        trump_suit="H",
        your_hand=["AS", "5S", "KH"],
        bids_so_far=[1, 1, 0, 1],
        tricks_won_so_far=[0, 0, 0, 0],
        current_trick=[],
        cards_played_this_hand=[],
        trick_number=0,
        legal_cards=["AS", "5S", "KH"],
    )
    return replace(base, **over)


def _named(inp: PlayInput, card: str) -> dict[str, float]:
    return dict(zip(PLAY_FEATURE_NAMES, play_features(inp, card), strict=True))


LEAD = _make()
FOLLOW = _make(
    trump_suit=None,
    your_hand=["8S", "10S"],
    tricks_won_so_far=[0, 0, 1, 0],
    current_trick=[(2, "7S"), (3, "9S")],
    cards_played_this_hand=["5S", "3D", "KS", "2S", "7S", "9S"],
    trick_number=1,
    legal_cards=["8S", "10S"],
)
VOID = _make(
    seat=2,
    your_hand=["QC", "4H"],
    bids_so_far=[1, 1, 1, 0],
    tricks_won_so_far=[0, 1, 0, 0],
    current_trick=[(1, "7D")],
    cards_played_this_hand=["5S", "3H", "2S", "4S", "7D"],
    trick_number=1,
    legal_cards=["QC", "4H"],
)
SIX = _make(
    n_players=6,
    cards_dealt=2,
    dealer=5,
    trump_suit=None,
    your_hand=["AS", "AH"],
    bids_so_far=[1, 0, 0, 1, 0, 0],
    tricks_won_so_far=[0, 0, 0, 0, 0, 0],
    legal_cards=["AS", "AH"],
)


def test_names_version_and_state_slice() -> None:
    """Given the constants, then 29 names, State first, version 1."""
    assert PLAY_FEATURES_VERSION == 1
    assert len(PLAY_FEATURE_NAMES) == len(set(PLAY_FEATURE_NAMES)) == 29
    assert PLAY_FEATURE_NAMES[0] == "n_players"
    assert PLAY_FEATURE_NAMES[12] == "no_trump"
    assert PLAY_FEATURE_NAMES[13:17] == (
        "cards_in_hand",
        "trumps_in_hand",
        "led_suit_in_hand",
        "masters_in_hand",
    )
    assert PLAY_FEATURE_NAMES[17] == "rank_value"
    assert PLAY_FEATURE_NAMES[-1] == "known_voids_after"
    assert state_slice() == slice(0, 13)
    assert "no_trump" in PLAY_FEATURE_NAMES[state_slice()]


def test_lead_vectors() -> None:
    """Given a trump-hearts lead (4 players), then the values equal the TS test."""
    state = [4, 3, 0, 3, 0, 1, 3, 1, 0, 1, 2, 0, 0]
    assert play_features(LEAD, "AS") == [
        *state,
        3,
        1,
        2,
        0,
        14,
        0,
        1,
        0,
        1,
        0,
        0,
        12,
        0,
        0,
        3,
        0,
    ]
    assert play_features(LEAD, "KH") == [
        *state,
        3,
        1,
        1,
        0,
        13,
        1,
        1,
        0,
        1,
        0,
        1,
        12,
        0,
        1,
        3,
        0,
    ]
    assert play_features(LEAD, "5S") == [
        *state,
        3,
        1,
        2,
        0,
        5,
        0,
        1,
        0,
        1,
        0,
        8,
        12,
        1,
        0,
        3,
        0,
    ]
    for card in LEAD.legal_cards:
        assert play_features(LEAD, card)[state_slice()] == state


def test_follower_with_known_void_after() -> None:
    """Given a no-trump follower and seat 1 void in spades, known_voids_after is 1."""
    state = [4, 3, 1, 2, 2, 0, 1, 1, 0, 1, 2, 1, 1]
    assert play_features(FOLLOW, "8S") == [
        *state,
        2,
        0,
        2,
        0,
        8,
        0,
        1,
        0,
        0,
        0,
        3,
        0,
        1,
        0,
        2,
        1,
    ]
    assert play_features(FOLLOW, "10S") == [
        *state,
        *[2, 0, 2, 0, 10, 0, 1, 0, 1, 0, 3, 0, 0, 1, 2, 1],
    ]


def test_void_follower_holding_trump() -> None:
    """Given a void follower holding a trump (trump hearts), values match TS."""
    state = [4, 3, 1, 2, 1, 0, 2, 1, 0, 1, 1, 0, 0]
    assert play_features(VOID, "QC") == [
        *state,
        2,
        1,
        0,
        0,
        12,
        0,
        0,
        1,
        0,
        0,
        2,
        11,
        1,
        0,
        2,
        0,
    ]
    assert play_features(VOID, "4H") == [
        *state,
        2,
        1,
        0,
        0,
        4,
        1,
        0,
        0,
        1,
        0,
        10,
        11,
        0,
        1,
        2,
        0,
    ]


def test_six_player_no_trump_lead() -> None:
    """Given a 6-player no-trump lead with two aces, both are master, no trumps."""
    state = [6, 2, 0, 2, 0, 1, 5, 1, 0, 1, 1, 0, 1]
    expected = [*state, 2, 0, 1, 2, 14, 0, 1, 0, 1, 1, 0, 0, 1, 1, 2, 0]
    assert play_features(SIX, "AS") == expected
    assert play_features(SIX, "AH") == expected
    assert _named(_make(trump_suit=None), "KH")["unseen_trumps"] == 0


def test_master_once_higher_cards_are_played() -> None:
    """Given the higher spades are gone (no trump), then KS is master and 5D is not."""
    inp = _make(
        n_players=3,
        dealer=2,
        seat=1,
        trump_suit=None,
        your_hand=["KS", "5D"],
        bids_so_far=[1, 1, 1],
        tricks_won_so_far=[1, 0, 0],
        current_trick=[(0, "4S")],
        cards_played_this_hand=["AS", "2S", "3S", "4S"],
        trick_number=1,
        legal_cards=["KS"],
    )
    f = _named(inp, "KS")
    assert f["is_master"] == 1
    assert f["unseen_higher_in_suit"] == 0
    assert f["masters_in_hand"] == 1
    assert f["beats_winner"] == 1
    assert f["is_lowest_legal"] == f["is_highest_legal"] == 1


def test_face_up_trump_card_counts_as_unseen() -> None:
    """Given a trump hand, unseen_trumps counts 13 minus those in hand (D-009)."""
    assert _named(LEAD, "AS")["unseen_trumps"] == 12


def test_row_mapping_matches_input() -> None:
    """Given a recorded decisions row, then from_mapping builds the same PlayInput."""
    row = {
        "cards_dealt": 3,
        "dealer": 3,
        "seat": 2,
        "trump_card": "9H",
        "your_hand": ["QC", "4H"],
        "bids_so_far": [1, 1, 1, 0],
        "tricks_won_so_far": [0, 1, 0, 0],
        "current_trick": [{"seat": 1, "card": "7D"}],
        "cards_played_this_hand": ["5S", "3H", "2S", "4S", "7D"],
        "trick_number": 1,
        "legal_move_ids": ["play:QC", "play:4H"],
    }
    assert PlayInput.from_mapping(row) == VOID
    assert play_features(row, "4H") == play_features(VOID, "4H")
    no_trump = {**row, "trump_card": None}
    assert PlayInput.from_mapping(no_trump).trump_suit is None


def test_inconsistent_history_and_illegal_candidate_raise() -> None:
    """Given a bad trick_number or a card outside legal_cards, then ValueError."""
    with pytest.raises(ValueError, match="trick_number"):
        play_features(replace(LEAD, trick_number=1), "AS")
    with pytest.raises(ValueError, match="legal"):
        play_features(LEAD, "2C")


def _load_seed() -> dict[str, Any]:
    if not SEED.exists():
        pytest.skip(
            f"{SEED} absent: run `pnpm tsx scripts/make-play-feature-seed.ts` "
            "from the repository root to enable the TypeScript parity check"
        )
    return json.loads(SEED.read_text(encoding="utf-8"))


def test_seed_parity_with_typescript() -> None:
    """Given the TS scratch file, then Python equals it within 1e-9 on every vector."""
    seed = _load_seed()
    assert seed["features_version"] == PLAY_FEATURES_VERSION
    assert seed["names"] == list(PLAY_FEATURE_NAMES)
    count = leads = voids = no_trump = 0
    players: set[int] = set()
    regimes: set[bool] = set()
    worst = 0.0
    for entry in seed["entries"]:
        inp = PlayInput.from_mapping(entry["input"])
        assert PlayInput.from_mapping(entry["row"]) == inp
        players.add(inp.n_players)
        regimes.add(inp.trump_suit is None)
        for item in entry["cards"]:
            got = play_features(inp, item["card"])
            assert play_features(entry["row"], item["card"]) == got
            assert len(got) == len(item["features"]) == 29
            for name, a, b in zip(
                PLAY_FEATURE_NAMES, got, item["features"], strict=True
            ):
                worst = max(worst, abs(a - b))
                assert abs(a - b) <= TOLERANCE, (
                    f"{name}: {a} != {b} in {entry['input']}"
                )
            count += 1
            leads += not inp.current_trick
            led = got[_IDX["is_led_suit"]]
            voids += bool(inp.current_trick) and not led and got[_IDX["is_trump"]] == 0
            no_trump += inp.trump_suit is None
    assert count >= MIN_VECTORS
    assert players == {3, 4, 5, 6}
    assert regimes == {True, False}
    assert leads > 0 and voids > 0 and no_trump > 0
    assert worst <= TOLERANCE
