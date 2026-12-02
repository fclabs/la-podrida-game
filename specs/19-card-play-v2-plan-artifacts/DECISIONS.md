# Decisions: card-play v2

## D-001: Suit tie order for R2 (rollout-v2)
- Context: spec 19 §7.1 says ties between non-trump master suits with equal hand counts go to "the suit that comes first in `knowledge.deck`'s suit order". `chooseRolloutV2Card` has no `knowledge`; it receives `deckCards` (the dealt deck) instead.
- Decision: ties go to the suit that appears first in `deckCards` (buildDeck order = `deck.suits` order). Equivalent to the spec for a deck built by `buildDeck`.
- Rejected: adding `deck.suits` order via the `deck` field only (identical result, but the plan fixed `deckCards`); random tie-break (breaks determinism, NFR-1904).
- Consequences: callers must pass `deckCards` in deck order; french-52 tie order is S, H, D, C.

## D-002: R1/R2 candidates are restricted to `legal`
- Context: when leading, every hand card is legal, but the function accepts an arbitrary `legal` list.
- Decision: masters and R1 candidates are drawn from `legal`; suit sizes are counted over the full `hand` (spec: "all cards, legal or not"). Strength ties go to the first card in `legal` order.
- Rejected: choosing masters from `hand` (could return an illegal card).
- Consequences: none for real leads (legal == hand).

## D-003: Weighting a null history, and the >= 100 plays fixture
- Context: `logWeight` needs `knowledge.playedTricks`, which can be `null` (legacy hand); a real 6-player french-52 hand has at most 8 tricks (~35-40 opponent plays), so VC-1904's "at least 100 observed plays" cannot come from a real hand.
- Decision: `logWeight` treats a `null` history as no completed tricks (the policy must return the `to-bid-v1` choice before calling it, per VC-1906). The VC-1904 fixture is synthetic (24 tricks x 6 seats cycling the deck, stub `legalPlays`) and a separate test runs real recorded decisions.
- Rejected: throwing on null (adds an error path the policy never reaches); capping VC-1904 at a real hand (cannot reach 100).
- Consequences: none for it. 3.
