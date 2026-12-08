"""The v3 bid features (``FEATURES_V3_VERSION = 3``), spec 18 section 7.2.

A model input has 49 numbers: the 38 situation features of v2, six new situation
features (positions 39..44), then the 5 candidate-dependent features of v2 (45..49).
The situation vector ``x`` has 44 numbers; the model input is ``[*x, *tail]``. Must
agree with ``src/players/features/bid-features-v3.ts`` within 1e-9 on
``tests/fixtures/bid-q4-features.json``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Final

from bid_model.features import _RANK_VALUES, _SUITS, BidInput
from bid_model.features_v2 import (
    BID_FEATURE_NAMES,
    FEATURE_NAMES_V2,
    bid_candidate_features,
    bid_features_v2,
)

__all__ = [
    "EXTRA_FEATURE_NAMES_V3",
    "FEATURES_V3_VERSION",
    "FEATURE_NAMES_V3",
    "SITUATION_NAMES_V3",
    "bid_candidate_features_v3",
    "bid_features_v3",
]

FEATURES_V3_VERSION: Final[int] = 3

EXTRA_FEATURE_NAMES_V3: Final[tuple[str, ...]] = (
    "trump_run",
    "top_trump_run",
    "n_ak_suits",
    "n_low_cards",
    "bid_spread_before",
    "last_bid_before",
)
SITUATION_NAMES_V3: Final[tuple[str, ...]] = (
    *FEATURE_NAMES_V2,
    *EXTRA_FEATURE_NAMES_V3,
)
FEATURE_NAMES_V3: Final[tuple[str, ...]] = (*SITUATION_NAMES_V3, *BID_FEATURE_NAMES)

_ACE: Final[int] = 14
_KING: Final[int] = 13
_LOW_MAX: Final[int] = 6


def _longest_run(ranks: Sequence[int]) -> int:
    """Length of the longest run of consecutive values (duplicates ignored)."""
    best = run = 0
    previous: int | None = None
    for r in sorted(set(ranks)):
        run = run + 1 if previous is not None and r == previous + 1 else 1
        best = max(best, run)
        previous = r
    return best


def bid_features_v3(bid: BidInput) -> list[float]:
    """The 44 situation features (v2's 38, then the six new ones)."""
    trump_suit = None if bid.trump_card is None else bid.trump_card[-1:]
    trump_ranks: list[int] = []
    by_suit: dict[str, set[int]] = {s: set() for s in _SUITS}
    low = 0
    for card_id in bid.your_hand:
        rank = _RANK_VALUES[card_id[:-1]]
        suit = card_id[-1:]
        by_suit[suit].add(rank)
        if suit == trump_suit:
            trump_ranks.append(rank)
        if rank <= _LOW_MAX:
            low += 1

    top_run = 0
    while (_ACE - top_run) in trump_ranks:
        top_run += 1

    ak_suits = sum(
        1
        for suit, ranks in by_suit.items()
        if suit != trump_suit and _ACE in ranks and _KING in ranks
    )

    before = [b for b in bid.bids_so_far if b is not None]
    mean = sum(before) / len(before) if before else 0.0
    spread = (
        0.0
        if len(before) < 2
        else math.sqrt(sum((b - mean) ** 2 for b in before) / len(before))
    )

    n = bid.n_players
    pos = (bid.seat - bid.dealer - 1) % n
    previous = bid.bids_so_far[(bid.seat - 1) % n]
    last_bid = 0 if pos == 0 or previous is None else previous

    return [
        *bid_features_v2(bid),
        _longest_run(trump_ranks),
        top_run,
        ak_suits,
        low,
        spread,
        last_bid,
    ]


def bid_candidate_features_v3(x: Sequence[float], bid: float) -> list[float]:
    """The 5 per-candidate-bid features, given ``x`` (44 or 38 situation features)."""
    return bid_candidate_features(x, bid)
