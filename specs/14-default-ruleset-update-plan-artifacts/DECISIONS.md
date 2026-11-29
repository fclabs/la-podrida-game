# DECISIONS (spec 14)

## D-001: Schema shape of the widened rule and hand fields (Iteration 1)

**Context**: The spec (FR-1440, FR-1441, 7.3) needs an optional no-trump flag, a boolean void flag
and a nullable trump, without invalidating any stored value (BR-1403).
**Decision**: `trump` stays a strict object with an optional `noTrumpOnMaxHand: boolean`;
`mustTrumpWhenVoid` becomes `z.boolean()`; `HandStateSchema` makes `trumpCard`/`trumpSuit` nullable
with a refine that both are null or both set; `HandResultSchema.trumpSuit` and the `hand-dealt`
`trumpCard` become nullable.
**Rejected**: a `trump` discriminated union (breaks `{ source }` parsing and the strict shape);
making the pair a single nested object (changes stored JSON); defaulting the flag to `false`
(spec BR-101: no defaults, and `getPreset` for other presets must have no `noTrumpOnMaxHand` key).
**Consequences**: `HandStateSchema` now carries a refine (issue path `['trumpSuit']`); all consumers
handle `null`; pre-spec JSON parses unchanged.

## D-002: Legacy presets live in a test-support module (Iteration 1)

**Context**: After Iteration 4 `getPreset('argentina-fidepo')` changes, but golden, replay and
void-rule tests must keep exercising the old rules.
**Decision**: `tests/unit/support/legacy-presets.ts` exports `LEGACY_PRESETS`, a verbatim copy
of the four pre-spec presets (plain module, not collected as a test, not frozen).
**Rejected**: building old rules by mutating `getPreset` output (breaks once presets change).
**Consequences**: later iterations import it; it must never be edited.

## D-003: Minimal null handling for non-schema consumers (Iteration 1)

**Context**: Typecheck failed on consumers of the nullable trump; behavior must not change.
**Decision**: `trickWinner` and `legalPlays` treat a null trump as "no trump" (`highestTrump` null,
no trump cards); `view.ts`/`handDealtEvent` copy a nullable trump; existing tests received only `!`
assertions and widened expected types in `types.test.ts`; datagen got the null guards of I-8.
**Rejected**: leaving the existing tests failing typecheck; changing consumer behavior early.
**Consequences**: `legalPlays` with null trump and `mustTrumpWhenVoid: true` returns the whole hand
for a void seat (no trumps exist), as spec 14 requires for no-trump hands; no pre-spec rule set
reaches it.

## Iteration 2: no new decisions

I-3 and I-4 of the plan were implemented as written. Test-only choice (not locked): the engine
tests build synthetic rules with a local `synthetic()` helper over `LEGACY_PRESETS` instead of
extending `rulesWith` (which reads `getPreset` and will change in Iteration 4).

## Iteration 3: no new decisions

I-8 was already implemented in Iteration 1; this iteration only bumped `GENERATOR_VERSION` to 2 and
added tests. Test-only choices (not locked): null-trump `validate` coverage edits `hands` rows of a
CLI-generated run (the shipped preset cannot yet produce no-trump hands); recorder coverage uses
synthetic rules and passes `maxMoves: 5000` because the `runAiLoop` default is still 1000.

## D-004: Engine test helpers are pinned to legacy rules; shipped default has its own helper (Iteration 4)

**Context**: After the switch, `getPreset('argentina-fidepo')` changes hand 0 to a 1-card hand, so
dozens of engine/service tests that rely on the old structure (hand 0 = whole deck, void seats
must trump, 22 hands) would fail for reasons unrelated to what they test.
**Decision**: `tests/unit/engine/helpers.ts` `newGame` and `rulesWith` now build from
`LEGACY_PRESETS` (via `legacyRules(id)`); the three other presets are identical to legacy, so only
argentina changes. `newShippedGame` uses `getPreset` and serves the perf tests and the new default
tests. `golden.test.ts` builds its game from `LEGACY_PRESETS` directly; literals untouched.
**Rejected**: editing each test's literals to the new plan (loses the old-rule coverage, large
churn); making `newGame` use `getPreset` and repointing each caller.
**Consequences**: the old-rule engine path stays covered; the new default is covered by the new
tests, `no-leak`, `test:sim` and the perf tests. Never edit `LEGACY_PRESETS`.

## D-005: `smoke` conflict step tolerates a single legal move (Iteration 4)

**Context**: Surprising fallout. The human's first decision is now a 1-card bid; when the human is
dealer the restriction can leave one legal bid, and `scripts/smoke.ts` failed with "fewer than 2
legal moves" (spec 11 FR-1118 says the step then fails). Smoke tests became flaky (random ids).
**Decision**: when only one legal move exists the step sends the same move twice concurrently
(different clientRequestId, same version): one answers 200, the other 409 with an update.
**Rejected**: leaving the flake; forcing a dealer-free game (the service creates the seed).
**Consequences**: spec 11's "fewer than 2 entries fails" no longer holds; the check is still
meaningful (one winner, one version conflict).

## D-006: `DisplayModel.over` marks game over for the `Sin triunfo` predicate (Iteration 5)

**Context**: I-6 needs "not game over" in the table predicate; the display model had no such field,
and the table is also rendered from the event reducer state, not only from views.
**Decision**: add `over: boolean`. `viewToDisplay` sets `view.phase === 'game-over'`; `emptyTable`
sets false; `applyEvent` sets true on a `game-over` event; other events keep it. Table shows
`Sin triunfo` iff `trumpCard === null && dealt && !over`.
**Rejected**: passing `phase` as a Table prop (more plumbing); deriving from `toAct === null`
(also null between events).
**Consequences**: the existing display test "game-over changes nothing" now expects `over: true`;
anything building a `DisplayModel` literal must set `over`.

## Iteration 7: no new decisions

The refusal uses the existing `ValidationError(1, ...)` path as the plan said; the printed line therefore
carries the standard `check 1 (manifest):` prefix. Test-only choice: the VC-1474 test deletes a games shard
file to prove the refusal runs before the file checks.
