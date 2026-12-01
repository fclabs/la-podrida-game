"""The v2 bid features (``FEATURES_V2_VERSION = 2``) of the Q model.

The 29 v1 features followed by 9 extras; a model input adds 5 features that depend on
the candidate bid. Must agree with ``src/players/features/bid-features-v2.ts`` within
1e-9 on ``tests/fixtures/bid-features-v2.json``.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Final

from bid_model.features import (
    _RANK_VALUES,
    _SUITS,
    FEATURE_NAMES,
    BidInput,
    bid_features,
)

__all__ = [
    "BID_FEATURE_NAMES",
    "EXTRA_FEATURE_NAMES",
    "FEATURES_V2_VERSION",
    "FEATURE_NAMES_V2",
    "bid_candidate_features",
    "bid_features_v2",
]

FEATURES_V2_VERSION: Final[int] = 2

EXTRA_FEATURE_NAMES: Final[tuple[str, ...]] = (
    "trump_card_rank",
    "second_trump_rank",
    "outstanding_higher_trumps",
    "second_longest_suit",
    "mean_rank",
    "est_minus_unclaimed",
    "est_minus_fair",
    "bids_vs_fair",
    "n_ten_plus",
)
BID_FEATURE_NAMES: Final[tuple[str, ...]] = (
    "bid",
    "bid_minus_est",
    "bid_minus_unclaimed_pb",
    "bid_minus_fair",
    "bid_ratio",
)
FEATURE_NAMES_V2: Final[tuple[str, ...]] = (*FEATURE_NAMES, *EXTRA_FEATURE_NAMES)

_IDX: Final[dict[str, int]] = {name: i for i, name in enumerate(FEATURE_NAMES)}


def _rank(card_id: str) -> int:
    return _RANK_VALUES[card_id[:-1]]


def bid_features_v2(bid: BidInput) -> list[float]:
    """The 38 situation features (v1 order, then the extras)."""
    base = bid_features(bid)
    trump_suit = None if bid.trump_card is None else bid.trump_card[-1:]
    lengths = dict.fromkeys(_SUITS, 0)
    trump_ranks: list[int] = []
    rank_sum = ten_plus = 0
    for card_id in bid.your_hand:
        rank = _rank(card_id)
        lengths[card_id[-1:]] += 1
        rank_sum += rank
        ten_plus += rank >= 10
        if card_id[-1:] == trump_suit:
            trump_ranks.append(rank)
    trump_ranks.sort(reverse=True)

    turned = 0 if bid.trump_card is None else _rank(bid.trump_card)
    top = trump_ranks[0] if trump_ranks else 0
    outstanding = 0 if not trump_ranks else 14 - top - (1 if turned > top else 0)
    second_longest = sorted(lengths.values(), reverse=True)[1]
    est = base[_IDX["est_baseline"]]
    return [
        *base,
        turned,
        trump_ranks[1] if len(trump_ranks) >= 2 else 0,
        outstanding,
        second_longest,
        rank_sum / bid.cards_dealt,
        est - base[_IDX["tricks_unclaimed"]],
        est - base[_IDX["fair_share"]],
        base[_IDX["sum_bids_before"]] - base[_IDX["pos"]] * base[_IDX["fair_share"]],
        ten_plus,
    ]


def bid_candidate_features(x: Sequence[float], bid: float) -> list[float]:
    """The 5 per-candidate-bid features, given the 38 situation features."""
    return [
        bid,
        bid - x[_IDX["est_baseline"]],
        bid - x[_IDX["unclaimed_per_bidder"]],
        bid - x[_IDX["fair_share"]],
        bid / x[_IDX["cards_dealt"]],
    ]
