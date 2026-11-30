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
