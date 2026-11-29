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
