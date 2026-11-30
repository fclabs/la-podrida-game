"""The bid features of spec 15 section 7.5 (``FEATURES_VERSION = 1``).

Must agree with ``src/players/features/bid-features.ts`` within 1e-9 on
``tests/fixtures/bid-features.json`` (FR-1533). Pure functions; nothing runs at import.
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

__all__ = [
    "FEATURES_VERSION",
    "FEATURE_NAMES",
    "INT_FEATURES",
    "BidInput",
    "bid_features",
    "fnv1a32",
    "round_half_up",
]

FEATURES_VERSION: Final[int] = 1

FEATURE_NAMES: Final[tuple[str, ...]] = (
    "n_players",
    "cards_dealt",
    "pos",
    "is_dealer",
    "bidders_left",
    "has_trump",
    "fair_share",
    "sum_bids_before",
    "tricks_unclaimed",
    "unclaimed_per_bidder",
    "max_bid_before",
    "mean_bid_before",
    "n_zero_bids_before",
    "forbidden_bid",
    "n_trumps",
    "top_trump_rank",
    "n_trumps_high",
    "n_aces_off",
    "n_kings_off",
    "n_queens_off",
    "n_kings_alone",
    "n_voids",
    "n_singletons",
    "n_doubletons",
    "longest_suit",
    "longest_off_suit",
    "hcp",
    "est_baseline",
    "n_top_in_suit",
)

# Features stored as 64-bit floats; every other feature is an integer count.
_FLOAT_FEATURES: Final[frozenset[str]] = frozenset(
    {"fair_share", "unclaimed_per_bidder", "mean_bid_before", "est_baseline"}
)
INT_FEATURES: Final[frozenset[str]] = frozenset(FEATURE_NAMES) - _FLOAT_FEATURES

_SUITS: Final[tuple[str, ...]] = ("S", "H", "D", "C")
_RANK_VALUES: Final[dict[str, int]] = {
    **{str(r): r for r in range(2, 11)},
    "J": 11,
    "Q": 12,
    "K": 13,
    "A": 14,
}
_HCP: Final[dict[int, int]] = {14: 4, 13: 3, 12: 2, 11: 1}

# Constants of the baseline-v1 win probability (spec 7.1).
_TRUMP_BASE: Final[float] = 0.1
_TRUMP_SPAN: Final[float] = 0.9
_OFF_ACE: Final[float] = 0.75
_OFF_KING: Final[float] = 0.40
_OFF_QUEEN: Final[float] = 0.20

_FNV_OFFSET: Final[int] = 2166136261
_FNV_PRIME: Final[int] = 16777619


@dataclass(frozen=True, slots=True)
class BidInput:
    """The one input of the feature functions (names are the dataset columns)."""

    n_players: int
    cards_dealt: int
    dealer: int
    seat: int
    trump_card: str | None
    your_hand: Sequence[str]
    bids_so_far: Sequence[int | None]

    @classmethod
    def from_mapping(cls, row: Mapping[str, Any]) -> BidInput:
        return cls(
            n_players=int(row["n_players"]),
            cards_dealt=int(row["cards_dealt"]),
            dealer=int(row["dealer"]),
            seat=int(row["seat"]),
            trump_card=row["trump_card"],
            your_hand=list(row["your_hand"]),
            bids_so_far=list(row["bids_so_far"]),
        )


def fnv1a32(text: str) -> int:
    """Standard 32-bit FNV-1a over the UTF-8 bytes of ``text`` (unsigned)."""
    h = _FNV_OFFSET
    for byte in text.encode("utf-8"):
        h = ((h ^ byte) * _FNV_PRIME) & 0xFFFFFFFF
    return h


def round_half_up(x: float) -> int:
    """``floor(x + 0.5)``; never Python's banker's ``round`` (spec 4.1)."""
    return math.floor(x + 0.5)


def _split_card(card_id: str) -> tuple[int, str]:
    rank, suit = card_id[:-1], card_id[-1:]
    if rank not in _RANK_VALUES or suit not in _SUITS:
        raise ValueError(f"unsupported card {card_id!r}")
    return _RANK_VALUES[rank], suit


def _win_probability(rank: int, suit: str, trump_suit: str | None) -> float:
    if suit == trump_suit:
        return _TRUMP_BASE + _TRUMP_SPAN * ((rank - 2) / 12) ** 2
    if rank == 14:
        return _OFF_ACE
    if rank == 13:
        return _OFF_KING
    if rank == 12:
        return _OFF_QUEEN
    return 0.0


def bid_features(bid: BidInput) -> list[float]:
    """The 29 features of ``bid`` in ``FEATURE_NAMES`` order."""
    n = bid.n_players
    d = bid.cards_dealt
    pos = (bid.seat - bid.dealer - 1) % n
    is_dealer = pos == n - 1
    bidders_left = n - 1 - pos
    trump_suit = None if bid.trump_card is None else bid.trump_card[-1:]

    before = [b for b in bid.bids_so_far if b is not None]
    sum_before = sum(before)
    unclaimed = d - sum_before
    forbidden = unclaimed if is_dealer and 0 <= unclaimed <= d else -1

    by_suit: dict[str, list[int]] = {s: [] for s in _SUITS}
    n_trumps = top_trump = n_trumps_high = 0
    aces_off = kings_off = queens_off = hcp = 0
    est = 0.0
    for card_id in bid.your_hand:
        rank, suit = _split_card(card_id)
        by_suit[suit].append(rank)
        hcp += _HCP.get(rank, 0)
        est += _win_probability(rank, suit, trump_suit)
        if suit == trump_suit:
            n_trumps += 1
            top_trump = max(top_trump, rank)
            if rank >= 11:
                n_trumps_high += 1
        elif rank == 14:
            aces_off += 1
        elif rank == 13:
            kings_off += 1
        elif rank == 12:
            queens_off += 1

    kings_alone = voids = singletons = doubletons = 0
    longest = longest_off = top_in_suit = 0
    for suit, ranks in by_suit.items():
        length = len(ranks)
        voids += length == 0
        singletons += length == 1
        doubletons += length == 2
        longest = max(longest, length)
        if suit != trump_suit:
            longest_off = max(longest_off, length)
            if length == 1 and ranks[0] == 13:
                kings_alone += 1
        if 14 in ranks:
            top_in_suit += 1

    return [
        n,
        d,
        pos,
        int(is_dealer),
        bidders_left,
        0 if trump_suit is None else 1,
        d / n,
        sum_before,
        unclaimed,
        unclaimed / (bidders_left + 1),
        max(before) if before else 0,
        sum_before / len(before) if before else 0,
        sum(1 for b in before if b == 0),
        forbidden,
        n_trumps,
        top_trump,
        n_trumps_high,
        aces_off,
        kings_off,
        queens_off,
        kings_alone,
        voids,
        singletons,
        doubletons,
        longest,
        longest_off,
        hcp,
        est,
        top_in_suit,
    ]
