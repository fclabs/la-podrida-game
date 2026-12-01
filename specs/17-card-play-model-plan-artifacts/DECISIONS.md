# DECISIONS (append-only)

## D-001: Appended trick copies its plays  (Iteration 1)
**Context**: FR-1700 requires `playedTricks` elements with the same shape as `lastTrick`, set in the same step.
**Decision**: `playedTricks` gets `{ winner, plays: structuredClone(plays) }`; `lastTrick` keeps the original `plays` array.
**Rejected**: Sharing one `plays` array (an aliasing hazard if a later step mutates either).
**Consequences**: Values are deeply equal; identity differs.

## D-002: Round-trip means same content  (Iteration 1)
**Context**: VC-1771 asks a pre-spec game to round-trip unchanged through load/save; `GameStateSchema.parse` re-orders keys (`lastTrick` before `toAct`).
**Decision**: The test compares parsed JSON content and asserts the field stays absent; it does not compare bytes.
**Rejected**: Byte comparison (fails on harmless key order).
**Consequences**: Later stores of a loaded legacy game may differ from the original text in key order only.

## D-003: Knowledge is built in every phase for AI seats  (Iteration 2)
**Context**: FR-1701 says the context carries `knowledge` when an AI seat is to act; it does not exclude bidding decisions.
**Decision**: `runAiLoop` attaches `knowledge` to every AI decision (bidding and play), none for human seats.
**Rejected**: Attaching it only in the playing phase (adds a branch; policies already distinguish bid and play moves).
**Consequences**: One structuredClone of `playedTricks` per AI decision; existing strategies ignore it.

## D-004: `legalPlays` wrapper uses a synthetic hand  (Iteration 2)
**Context**: The engine's `legalPlays(hand, seat, rules, deck)` takes a `HandState`, but `PlayKnowledge.legalPlays(cards, trickPlays)` must not expose any hand (FR-1703, BR-1704).
**Decision**: The wrapper builds a one-seat `HandState` from its arguments and captures only `trumpSuit`, `rules`, `deck`.
**Rejected**: Closing over the real `HandState` (would hold every hand in the closure).
**Consequences**: The engine's rules are reused exactly; only `hands`, `currentTrick`, `trumpSuit` matter to it.

## D-005: Composite requires knowledge for playing decisions  (Iteration 3)
**Context**: `knowledge` is optional on `AIStrategy.choose`; `runAiLoop` always supplies it for AI seats, but a caller outside it may not.
**Decision**: A composite throws a plain `Error` ("needs PlayKnowledge for a playing decision") when a playing decision arrives without it; bidding decisions do not need it.
**Rejected**: Falling back to `chooseToBidPlay` (needs a deck and hides a wiring bug; to-bid-v1 would then differ in meaning).
**Consequences**: Misuse fails loudly; no production path hits it.

## D-006: Composite objects are cached per name  (Iteration 3)
**Context**: FR-1712 says plain names are the same object each call; composites have no such requirement.
**Decision**: `getStrategy` caches composites in a module-level Map so repeated calls return one object.
**Consequences**: Cheap per-seat creation in `createPlayers`; the composite is stateless.

## D-007: No suit inference when following suit is not mandatory  (Iteration 4)
**Context**: FR-1721 infers a void from any off-suit play; with `rules.mustFollowSuit` false an off-suit play proves nothing.
**Decision**: When `knowledge.rules.mustFollowSuit` is false the tracker infers no voids and no noTrump.
**Rejected**: Following FR-1721 literally (would produce impossible-to-satisfy constraints for such rules).
**Consequences**: Identical to the spec for every preset (all follow suit); `buildDeck` imports from `@/src/domain/decks`, so the layer rule holds.

## D-008: Rollout seat order and bookkeeping  (Iteration 5)
**Context**: Rollouts need who plays next, who leads after a trick, each seat's tricks and card count.
**Decision**: The deciding seat is next to act. After its card, seats `me+1, me+2, ...` (mod players) play until the trick has one play per seat (an already partial `view.currentTrick` is kept as the start). The trick winner (`knowledge.trickWinner`) leads the next trick and the order restarts from it. The rollout ends when the deciding seat's hand is empty (all hands are then equal). Tricks so far = `view.seats[s].tricksWon` (a test confirms it equals the `playedTricks` winners); bids = `view.seats[s].bid ?? 0`; own hand = `view.yourHand`; other hands = the sampled `Deal.hands` (copied per rollout); cards left R = sum of `cardCount`.
**Rejected**: Recounting tricks from `playedTricks` (duplicate source of truth).
**Consequences**: Assumes `view.seats[i].seat === i` (true for every game; `to-bid-v1` relies on it too).

## D-009: Ties and means  (Iteration 5)
**Context**: FR-1740: ties go to the first move.
**Decision**: Means are exact `sum / K` over the same K for every candidate, compared with strict `>`, so the first top mean wins.
**Consequences**: Deterministic for fixed inputs; no epsilon.

## D-010: Test-only rule injection  (Iteration 5)
**Context**: VC-1746 needs a stub per-seat rule.
**Decision**: `scoreCandidatesWith(..., rule)` is exported as a test hook; `scoreCandidates` and the policy fix `rule = chooseToBidCard`.
**Consequences**: One extra exported name; no runtime switch in the policy.

## D-011: Paired interval uses the sample sd, reusing eval-bids  (Iteration 7)
**Context**: FR-1750 gives CI = mean +- 1.96 sd / sqrt(g) without saying which sd.
**Decision**: Sample sd (n-1), by importing `pairedDifference` from `scripts/eval-bids.ts` (same formula spec 15 used) instead of forking it.
**Consequences**: Identical statistics across both evaluations; `eval-plays` depends on the `eval-bids` module (side-effect free on import).

## D-012: Output details fixed by the script  (Iteration 7)
**Context**: Section 7.4 says one decimal but illustrates decision ms as `x.xx`; gate output format is unspecified; the two composites cannot share work (their games diverge at the first play decision).
**Decision**: Rates, points and differences use one decimal; decision ms uses two (`x.xx / x.xx`, nearest-rank p50/p95). Gate lines: `gate: met (FR-1751)`, `gate: not met (FR-1751; failing: 3p, ...)`, `gate: not evaluated (partial run)`; FR-1753 line likewise. Only the seeds are shared between composites. Each cell block is printed as soon as it finishes.
**Consequences**: The timing column is last, so masking it is a one-line sed.

## D-013: Final ROLLOUT_WORK = 600, set by NFR-1701  (Iteration 8)
**Context**: NFR-1700 (decision p95 <= 10 ms) was already met at 4000 (p95 about 2 ms), but NFR-1701 (simulate ratio <= 6) was not: `simulate --players 5 --games 50` measured about 19x at 4000 (58 s vs 3.0 s), 6.8x at 1000 and 4.5x at the K floor (ROLLOUT_WORK <= 250, K = 8 everywhere). 1000-game runs: 700 -> 5.76x (340 s / 59 s).
**Decision**: ROLLOUT_WORK = 600, the highest round value that keeps the ratio under 6 with margin (measured 5.36x, 320.8 s vs 59.8 s). Frozen (BR-1701). Gate at this value is met, so the lower K does not block seating.
**Rejected**: 4000 or 8000 (decision time would allow them, but the ratio would be 19x or more; ratio is a Must-level NFR in the spec); 700 (5.76x leaves no margin for machine noise).
**Consequences**: Eval run takes about 50 min (not 2.5 h). K is near 8-10 for most decisions. Sim-suite runtime shrinks versus Iteration 6. The golden file was recorded at 600.
