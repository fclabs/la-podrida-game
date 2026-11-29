# Iteration 1: Artifacts, widened schemas, null-safe consumers

Commit: see `git log` (message "Phase 14: widen rule and hand schemas for no-trump hands (null-safe
consumers)").
Branch: `phase-14-default-ruleset-update`.

## Criteria results

- PASS VC-1440: `pnpm vitest run --project node tests/unit/domain` -> 8 files, 156 tests pass
  (new file `tests/unit/domain/no-trump-schemas.test.ts`: rejects `noTrumpOnMaxHand: 'yes'`, extra
  `trump` key, `mustTrumpWhenVoid: 'no'`; accepts true/false/absent).
- PASS VC-1441: same command; null/non-null trump mismatch rejected both ways, both null accepted,
  `HandResultSchema` and `hand-dealt` accept null trump.
- PASS VC-1442: same command; every `LEGACY_PRESETS` value parses (and has no `noTrumpOnMaxHand`
  key), a full game's states and events per legacy preset parse, the state-test fixture parses.
- PASS no behavior change: `pnpm test` (123 files pass, 1 skipped; 2085 tests). `git diff --stat --
  tests`: only `!` assertions, widened expected types in `types.test.ts`, and the null branch of
  `tests/sim/ledger.ts`; no expected value edited.
- PASS `pnpm typecheck && pnpm lint && pnpm test`.
- PASS `pnpm test:sim` -> 5 files, 3605 tests, 46 s.
- PASS artifacts written (this directory).

## Files

Added: `tests/unit/support/legacy-presets.ts`, `tests/unit/domain/no-trump-schemas.test.ts`,
`specs/14-default-ruleset-update-plan-artifacts/{CONTEXT.md,DECISIONS.md,iterations/01-widen-schemas.md}`.
Changed: `src/domain/schemas.ts`, `src/engine/{trick,play,engine,view}.ts`, `tests/sim/ledger.ts`,
`scripts/datagen/{cards,labels,schema,validate}.ts`, and the existing tests listed in CONTEXT.md.
Deleted: none.

## Deviations

- `src/score/**` needed no change (it never reads the trump; types flow from the schema).
- `scripts/datagen/recorder.ts` needed no change.
- `tests/unit/domain/types.test.ts` expected types widened (required by the type-equality
  assertions) and several existing tests got `!` assertions to compile; not in the plan's Touches
  list, but they change no expected values.

## Gotchas

- `HandStateSchema` now has a `.refine`; use `HandStateSchema.safeParse`, not `.shape`.
- `legalPlays` already treats a null trump as no trump but does not read `mustTrumpWhenVoid`.
- `LEGACY_PRESETS` is not frozen; clone before mutating.

## For the next iteration

- Implement I-3 in `dealHand` and I-4 in `legalPlays`; hand-completed/`view.ts` must emit null
  trump for no-trump hands (view already passes a null through).
- Build synthetic rules from `LEGACY_PRESETS['argentina-fidepo']` with overrides; `rulesWith` in
  `tests/unit/engine/helpers.ts` may help.
- `GENERATOR_VERSION` is 1 and presets are untouched; golden literals untouched.
