from __future__ import annotations

import json
import math

import pytest

from bid_model.features import (
    FEATURE_NAMES,
    FEATURES_VERSION,
    BidInput,
    bid_features,
    fnv1a32,
    round_half_up,
)
from tests.helpers import FIXTURE


def _feature(bid: BidInput, name: str) -> float:
    return bid_features(bid)[FEATURE_NAMES.index(name)]


def test_fixture_parity_with_typescript() -> None:
    """Given the TypeScript fixture, when Python computes each row, then it agrees."""
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fixture["features_version"] == FEATURES_VERSION
    assert fixture["feature_names"] == list(FEATURE_NAMES)
    assert len(fixture["rows"]) == 200
    for row in fixture["rows"]:
        got = bid_features(BidInput.from_mapping(row["input"]))
        assert len(got) == 29
        for name, a, b in zip(FEATURE_NAMES, got, row["features"], strict=True):
            assert math.isclose(a, b, rel_tol=0, abs_tol=1e-9), (name, a, b, row)


def test_hand_computed_row() -> None:
    """Given a 3-card hand with a trump ace, when featurized, then 7.5 holds."""
    bid = BidInput(4, 3, 0, 2, "5H", ["AH", "KS", "2D"], [None, 1, None, None])
    expected = {
        "n_players": 4, "cards_dealt": 3, "pos": 1, "is_dealer": 0,
        "bidders_left": 2, "has_trump": 1, "fair_share": 0.75,
        "sum_bids_before": 1, "tricks_unclaimed": 2,
        "unclaimed_per_bidder": 2 / 3, "max_bid_before": 1, "mean_bid_before": 1,
        "n_zero_bids_before": 0, "forbidden_bid": -1, "n_trumps": 1,
        "top_trump_rank": 14, "n_trumps_high": 1, "n_aces_off": 0,
        "n_kings_off": 1, "n_queens_off": 0, "n_kings_alone": 1, "n_voids": 1,
        "n_singletons": 3, "n_doubletons": 0, "longest_suit": 1,
        "longest_off_suit": 1, "hcp": 7, "est_baseline": 1.4, "n_top_in_suit": 1,
    }  # fmt: skip
    got = dict(zip(FEATURE_NAMES, bid_features(bid), strict=True))
    for name, value in expected.items():
        assert math.isclose(got[name], value, abs_tol=1e-9), name


def test_no_trump_hand() -> None:
    """Given no trump card, then every suit is off-suit."""
    bid = BidInput(3, 2, 0, 1, None, ["AS", "AH"], [None, None, None])
    assert _feature(bid, "has_trump") == 0
    assert _feature(bid, "n_trumps") == 0
    assert _feature(bid, "n_aces_off") == 2
    assert _feature(bid, "est_baseline") == 1.5
    assert _feature(bid, "n_top_in_suit") == 2


def test_dealer_forbidden_bid() -> None:
    """Given a dealer whose predecessors bid D-1 in total, then forbidden_bid is 1."""
    bid = BidInput(3, 4, 0, 0, "5H", ["2S", "3S", "4S", "5S"], [None, 2, 1])
    assert _feature(bid, "is_dealer") == 1
    assert _feature(bid, "forbidden_bid") == 1
    non_dealer = BidInput(3, 4, 0, 1, "5H", ["2S", "3S", "4S", "5S"], [None] * 3)
    assert _feature(non_dealer, "forbidden_bid") == -1


def test_forbidden_bid_out_of_range_is_minus_one() -> None:
    """Given predecessors who bid more than D, then no bid is forbidden."""
    bid = BidInput(3, 2, 0, 0, None, ["2S", "3S"], [None, 2, 2])
    assert _feature(bid, "forbidden_bid") == -1


def test_edge_readings_of_d007() -> None:
    """Given an all-trump hand, then longest_off_suit is 0 and voids use S,H,D,C."""
    bid = BidInput(3, 2, 0, 1, "5H", ["KH", "9H"], [None] * 3)
    assert _feature(bid, "longest_off_suit") == 0
    assert _feature(bid, "n_voids") == 3
    assert _feature(bid, "n_kings_alone") == 0
    assert _feature(bid, "n_top_in_suit") == 0
    ace_trump = BidInput(3, 1, 0, 1, "5H", ["AH"], [None] * 3)
    assert _feature(ace_trump, "n_top_in_suit") == 1


def test_unsupported_card_raises() -> None:
    """Given a spanish-40 card, then the features refuse it."""
    with pytest.raises(ValueError, match="RO"):
        bid_features(BidInput(3, 1, 0, 1, None, ["RO"], [None] * 3))


@pytest.mark.parametrize(
    ("text", "value"),
    [
        ("", 2166136261),
        ("a", 3826002220),
        ("foobar", 3214735720),
        ("g-1|0|0", 47088736),
        ("sim|3|2", 880801663),
        ("bid-5p-000042|20|4", 4247700007),
        ("ñandú|1|1", 3049619283),
    ],
)
def test_fnv1a32_pinned_pairs(text: str, value: int) -> None:
    """Given the pairs pinned by the TypeScript side, then fnv1a32 agrees."""
    assert fnv1a32(text) == value


def test_round_half_up() -> None:
    """Given halves, then they round up (not to even)."""
    assert [round_half_up(x) for x in (0.5, 1.5, 2.5, -0.5, 1.49)] == [1, 2, 3, 0, 1]
