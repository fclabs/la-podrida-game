"""Parity of the v3 bid features with TypeScript and the spec 18 section 7.2 values."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from bid_model import features_v3
from bid_model.features import BidInput
from bid_model.features_v2 import FEATURE_NAMES_V2, bid_features_v2
from bid_model.features_v3 import (
    FEATURE_NAMES_V3,
    FEATURES_V3_VERSION,
    bid_candidate_features_v3,
    bid_features_v3,
)

FIXTURE = (
    Path(__file__).resolve().parents[3] / "tests" / "fixtures" / "bid-q4-features.json"
)
TOLERANCE = 1e-9
_IDX = {name: i for i, name in enumerate(FEATURE_NAMES_V3)}


def _rows() -> list[dict[str, Any]]:
    return json.loads(FIXTURE.read_text(encoding="utf-8"))["rows"]


def _check_fixture() -> None:
    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fixture["features_version"] == FEATURES_V3_VERSION
    assert fixture["names"] == list(FEATURE_NAMES_V3)
    assert len(fixture["rows"]) >= 200
    for row in fixture["rows"]:
        bid = BidInput.from_mapping(row["input"])
        x = bid_features_v3(bid)
        got = [*x, *bid_candidate_features_v3(x, row["bid"])]
        assert len(got) == len(row["x"]) == 49
        for name, a, b in zip(FEATURE_NAMES_V3, got, row["x"], strict=True):
            assert abs(a - b) <= TOLERANCE, f"{name}: {a} != {b}"


def _input(
    hand: list[str],
    trump: str | None = "2D",
    bids: list[int | None] | None = None,
    seat: int = 1,
    dealer: int = 0,
    n: int = 4,
) -> BidInput:
    return BidInput(
        n_players=n,
        cards_dealt=len(hand),
        dealer=dealer,
        seat=seat,
        trump_card=trump,
        your_hand=hand,
        bids_so_far=bids if bids is not None else [None] * n,
    )


def _feature(bid: BidInput, name: str) -> float:
    return bid_features_v3(bid)[_IDX[name]]


def test_names_are_49_with_v2_prefix() -> None:
    """Given the v3 names, then 49 names, v2's 38 first, candidate names last."""
    assert len(FEATURE_NAMES_V3) == 49
    assert FEATURE_NAMES_V3[:38] == FEATURE_NAMES_V2
    assert FEATURE_NAMES_V3[38:44] == features_v3.EXTRA_FEATURE_NAMES_V3
    assert FEATURE_NAMES_V3[44:] == (
        "bid",
        "bid_minus_est",
        "bid_minus_unclaimed_pb",
        "bid_minus_fair",
        "bid_ratio",
    )


def test_fixture_parity_with_typescript() -> None:
    """Given the shared fixture, when Python recomputes each row, then it agrees."""
    _check_fixture()


def test_shared_features_equal_v2() -> None:
    """Given every fixture row, the first 38 values equal v2's."""
    for row in _rows():
        bid = BidInput.from_mapping(row["input"])
        assert bid_features_v3(bid)[:38] == bid_features_v2(bid)


@pytest.mark.parametrize(
    "wrong",
    [lambda ranks: 0, lambda ranks: len(ranks)],
    ids=["always-zero", "trump-count"],
)
def test_sabotaged_top_trump_run_fails_fixture_comparison(
    monkeypatch: pytest.MonkeyPatch, wrong: Callable[[list[int]], int]
) -> None:
    """Given a wrong top_trump_run, when the fixture comparison runs, then it fails."""
    original = features_v3.bid_features_v3

    def sabotaged(bid: BidInput) -> list[float]:
        out = original(bid)
        trump = bid.trump_card[-1:] if bid.trump_card else None
        ranks = [
            features_v3._RANK_VALUES[c[:-1]] for c in bid.your_hand if c[-1:] == trump
        ]
        out[_IDX["top_trump_run"]] = wrong(ranks)
        return out

    monkeypatch.setattr(f"{__name__}.bid_features_v3", sabotaged)
    with pytest.raises(AssertionError):
        _check_fixture()


def test_n_ak_suits_spec_hand() -> None:
    """Given A K of spades and A K Q of hearts with trump diamonds, then 2 A-K suits."""
    bid = _input(["AS", "KS", "AH", "KH", "QH"], trump="5D")
    assert _feature(bid, "n_ak_suits") == 2


def test_n_ak_suits_excludes_trump_suit_and_counts_all_without_trump() -> None:
    """Trump-suit A K is not off-suit; with no trump every suit counts."""
    hand = ["AS", "KS", "AH", "KH"]
    assert _feature(_input(hand, trump="5S"), "n_ak_suits") == 1
    assert _feature(_input(hand, trump=None), "n_ak_suits") == 2


@pytest.mark.parametrize(
    ("ranks", "expected"),
    [(["A", "K", "J"], 2), (["K", "Q", "J"], 0), (["A", "K", "Q"], 3)],
)
def test_top_trump_run(ranks: list[str], expected: int) -> None:
    """Given a trump hand, then top_trump_run is the unbroken run from the ace."""
    bid = _input([f"{r}D" for r in ranks], trump="5D")
    assert _feature(bid, "top_trump_run") == expected


def test_trump_run_longest_consecutive() -> None:
    """Given trumps 10 J Q and 5, then the longest run is 3."""
    assert _feature(_input(["10D", "JD", "QD", "5D"], trump="2D"), "trump_run") == 3


def test_no_trump_runs_are_zero() -> None:
    """Given a no-trump hand, then trump_run and top_trump_run are 0."""
    bid = _input(["AD", "KD", "QD"], trump=None)
    assert _feature(bid, "trump_run") == 0
    assert _feature(bid, "top_trump_run") == 0


def test_n_low_cards() -> None:
    """Given ranks 2..6 are low, then 7 and above are not."""
    assert _feature(_input(["2S", "6H", "7C", "AD"]), "n_low_cards") == 2


def test_bid_spread_before() -> None:
    """Given 0 or 1 prior bids spread is 0; given 1 and 3 it is the population sd 1."""
    hand = ["2S", "3S"]
    assert (
        _feature(_input(hand, seat=1, dealer=0, bids=[None] * 4), "bid_spread_before")
        == 0
    )
    assert (
        _feature(
            _input(hand, seat=2, dealer=0, bids=[None, 2, None, None]),
            "bid_spread_before",
        )
        == 0
    )
    assert (
        _feature(
            _input(hand, seat=3, dealer=0, bids=[None, 1, 3, None]), "bid_spread_before"
        )
        == 1
    )


def test_last_bid_before() -> None:
    """First bidder gives 0; otherwise the previous seat's bid."""
    hand = ["2S", "3S"]
    assert (
        _feature(_input(hand, seat=1, dealer=0, bids=[None] * 4), "last_bid_before")
        == 0
    )
    assert (
        _feature(
            _input(hand, seat=3, dealer=0, bids=[None, 1, 4, None]), "last_bid_before"
        )
        == 4
    )
    assert (
        _feature(
            _input(hand, seat=2, dealer=3, bids=[None, 1, None, 2]), "last_bid_before"
        )
        == 1
    )
