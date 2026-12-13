"""The per-card play features (``PLAY_FEATURES_VERSION = 1``), spec 20 section 7.1.

A model input is one vector of 29 numbers per (decision, candidate card): the State
block (13, identical for every candidate), the Hand block (4) and the Candidate block
(12). Must agree with ``src/players/features/play-features.ts`` within 1e-9
(spec 20 FR-2010). Definitions (DECISIONS D-008..D-011): strength is
``tier * 100 + rank - 2`` (tier 2 trump, 1 led suit, 0 other); the led suit is the suit
of the first card of ``current_trick``, else the candidate's own suit; unseen cards are
the 52 cards minus the hand minus the cards played (the face-up trump card stays
unseen); voids are rebuilt from ``cards_played_this_hand`` (first leader
``(dealer + 1) % n``, the winner of a trick leads the next), not from any tracker.
Pure functions; nothing runs at import.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

from bid_model.features import _RANK_VALUES, _SUITS

__all__ = [
    "PLAY_FEATURES_VERSION",
    "PLAY_FEATURE_NAMES",
    "PlayInput",
    "play_features",
    "state_slice",
]

PLAY_FEATURES_VERSION: Final[int] = 1

_STATE_NAMES: Final[tuple[str, ...]] = (
    "n_players",
    "cards_dealt",
    "trick_number",
    "tricks_left",
    "position_in_trick",
    "is_leader",
    "seats_after",
    "bid",
    "tricks_won",
    "need",
    "others_need_sum",
    "others_over_count",
    "no_trump",
)
_HAND_NAMES: Final[tuple[str, ...]] = (
    "cards_in_hand",
    "trumps_in_hand",
    "led_suit_in_hand",
    "masters_in_hand",
)
_CANDIDATE_NAMES: Final[tuple[str, ...]] = (
    "rank_value",
    "is_trump",
    "is_led_suit",
    "is_off_suit",
    "beats_winner",
    "is_master",
    "unseen_higher_in_suit",
    "unseen_trumps",
    "is_lowest_legal",
    "is_highest_legal",
    "n_legal",
    "known_voids_after",
)
PLAY_FEATURE_NAMES: Final[tuple[str, ...]] = (
    *_STATE_NAMES,
    *_HAND_NAMES,
    *_CANDIDATE_NAMES,
)

_PLAY_PREFIX: Final[str] = "play:"
_RANK_IDS: Final[tuple[str, ...]] = tuple(_RANK_VALUES)
_DECK: Final[tuple[str, ...]] = tuple(f"{r}{s}" for s in _SUITS for r in _RANK_IDS)


def state_slice() -> slice:
    """Indices of the State group of a vector (the state-only baseline, FR-2021)."""
    return slice(0, len(_STATE_NAMES))


@dataclass(frozen=True, slots=True)
class PlayInput:
    """The one input of the feature functions (names are the dataset columns).

    ``trump_suit`` is a suit letter or ``None``; ``trick_number`` is 0-based (completed
    tricks); ``legal_cards`` are card ids (no ``play:`` prefix); ``current_trick`` is a
    list of ``(seat, card id)`` in play order.
    """

    n_players: int
    cards_dealt: int
    dealer: int
    seat: int
    trump_suit: str | None
    your_hand: Sequence[str]
    bids_so_far: Sequence[int]
    tricks_won_so_far: Sequence[int]
    current_trick: Sequence[tuple[int, str]]
    cards_played_this_hand: Sequence[str]
    trick_number: int
    legal_cards: Sequence[str]

    @classmethod
    def from_mapping(cls, row: Mapping[str, Any]) -> PlayInput:
        """From a recorded ``decisions`` row or from a parity-file ``input`` object.

        Row mapping: ``n_players = len(bids_so_far)``; ``trump_suit`` is the last
        character of ``trump_card`` (``None`` when it is null); ``legal_cards`` are
        ``legal_move_ids`` with the ``play:`` prefix removed; ``current_trick`` entries
        ``{seat, card}`` become ``(seat, card)``. Other columns are copied. A mapping
        that already has ``trump_suit`` / ``legal_cards`` / ``n_players`` uses them.
        """
        bids = [int(b) for b in row["bids_so_far"]]
        if "trump_suit" in row:
            trump = row["trump_suit"]
        else:
            trump = None if row["trump_card"] is None else str(row["trump_card"])[-1:]
        if "legal_cards" in row:
            legal = [str(c) for c in row["legal_cards"]]
        else:
            legal = [m.removeprefix(_PLAY_PREFIX) for m in row["legal_move_ids"]]
        return cls(
            n_players=int(row.get("n_players", len(bids))),
            cards_dealt=int(row["cards_dealt"]),
            dealer=int(row["dealer"]),
            seat=int(row["seat"]),
            trump_suit=trump,
            your_hand=list(row["your_hand"]),
            bids_so_far=bids,
            tricks_won_so_far=[int(t) for t in row["tricks_won_so_far"]],
            current_trick=[
                (int(p["seat"]), str(p["card"])) for p in row["current_trick"]
            ],
            cards_played_this_hand=list(row["cards_played_this_hand"]),
            trick_number=int(row["trick_number"]),
            legal_cards=legal,
        )


def _split(card_id: str) -> tuple[int, str]:
    rank, suit = card_id[:-1], card_id[-1:]
    if rank not in _RANK_VALUES or suit not in _SUITS:
        raise ValueError(f"unsupported card {card_id!r}")
    return _RANK_VALUES[rank], suit


def _strength(card_id: str, trump: str | None, led: str | None) -> int:
    rank, suit = _split(card_id)
    tier = 2 if suit == trump else 1 if suit == led else 0
    return tier * 100 + rank - 2


def _voids(inp: PlayInput) -> dict[int, set[str]]:
    """Seats known void in a suit, rebuilt from the played cards (D-009)."""
    n = inp.n_players
    done = inp.trick_number
    if len(inp.cards_played_this_hand) != done * n + len(inp.current_trick):
        raise ValueError(
            f"play-features: {len(inp.cards_played_this_hand)} cards played but "
            f"trick_number {done} and {len(inp.current_trick)} in the current trick"
        )
    voids: dict[int, set[str]] = {s: set() for s in range(n)}

    def scan(plays: Sequence[tuple[int, str]]) -> None:
        led = _split(plays[0][1])[1]
        for seat, card in plays[1:]:
            if _split(card)[1] != led:
                voids[seat].add(led)

    leader = (inp.dealer + 1) % n
    for t in range(done):
        plays = [
            ((leader + j) % n, card)
            for j, card in enumerate(inp.cards_played_this_hand[t * n : (t + 1) * n])
        ]
        scan(plays)
        led = _split(plays[0][1])[1]
        best = plays[0]
        for p in plays:
            if _strength(p[1], inp.trump_suit, led) > _strength(
                best[1], inp.trump_suit, led
            ):
                best = p
        leader = best[0]
    if inp.current_trick:
        scan(inp.current_trick)
    return voids


def _state_features(inp: PlayInput) -> list[float]:
    n = inp.n_players
    position = len(inp.current_trick)
    bid = inp.bids_so_far[inp.seat]
    won = inp.tricks_won_so_far[inp.seat]
    need_sum = 0
    over = 0
    for s in range(n):
        if s == inp.seat:
            continue
        need = inp.bids_so_far[s] - inp.tricks_won_so_far[s]
        if need > 0:
            need_sum += need
        if need < 0:
            over += 1
    return [
        float(v)
        for v in (
            n,
            inp.cards_dealt,
            inp.trick_number,
            inp.cards_dealt - inp.trick_number,
            position,
            1 if position == 0 else 0,
            n - 1 - position,
            bid,
            won,
            bid - won,
            need_sum,
            over,
            1 if inp.trump_suit is None else 0,
        )
    ]


def _candidate_features(inp: PlayInput, card: str) -> list[float]:
    if card not in inp.legal_cards:
        raise ValueError(
            f"play-features: candidate {card!r} is not among the legal cards"
        )
    voids = _voids(inp)
    trump = inp.trump_suit
    gone = {*inp.your_hand, *inp.cards_played_this_hand}
    unseen = [c for c in _DECK if c not in gone]
    played_led = _split(inp.current_trick[0][1])[1] if inp.current_trick else None
    n_after = inp.n_players - len(inp.current_trick)
    after = [(inp.seat + k) % inp.n_players for k in range(1, n_after)]
    rank, suit = _split(card)
    led = played_led if played_led is not None else suit

    def is_master(c: str, led_suit: str) -> bool:
        s = _strength(c, trump, led_suit)
        return all(_strength(u, trump, led_suit) <= s for u in unseen)

    masters = trumps = led_in_hand = 0
    for c in inp.your_hand:
        c_suit = _split(c)[1]
        if c_suit == trump:
            trumps += 1
        if c_suit == led:
            led_in_hand += 1
        if is_master(c, played_led if played_led is not None else c_suit):
            masters += 1

    beats = 1
    if inp.current_trick:
        winner = max(_strength(c, trump, led) for _, c in inp.current_trick)
        beats = 1 if _strength(card, trump, led) > winner else 0

    legal = [_strength(c, trump, played_led) for c in inp.legal_cards]
    mine = _strength(card, trump, played_led)
    is_trump = suit == trump
    is_led = suit == led
    return [
        float(v)
        for v in (
            len(inp.your_hand),
            trumps,
            led_in_hand,
            masters,
            rank,
            1 if is_trump else 0,
            1 if is_led else 0,
            1 if not is_trump and not is_led else 0,
            beats,
            1 if is_master(card, led) else 0,
            sum(1 for u in unseen if _split(u)[1] == suit and _split(u)[0] > rank),
            0 if trump is None else sum(1 for u in unseen if _split(u)[1] == trump),
            1 if mine <= min(legal) else 0,
            1 if mine >= max(legal) else 0,
            len(inp.legal_cards),
            sum(1 for s in after if led in voids[s]),
        )
    ]


def play_features(
    row_or_input: Mapping[str, Any] | PlayInput, card: str
) -> list[float]:
    """The 29-number vector (``PLAY_FEATURE_NAMES`` order) of playing ``card``.

    ``row_or_input`` is a ``PlayInput`` or a mapping accepted by
    ``PlayInput.from_mapping`` (a recorded ``decisions`` row works directly).
    """
    inp = (
        row_or_input
        if isinstance(row_or_input, PlayInput)
        else PlayInput.from_mapping(row_or_input)
    )
    return [*_state_features(inp), *_candidate_features(inp, card)]
