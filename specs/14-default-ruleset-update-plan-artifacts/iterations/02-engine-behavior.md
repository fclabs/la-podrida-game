# Iteration 2: Engine behavior (void rule, no-trump hands)

Commit: see `git log` (message "Phase 14: engine honors mustTrumpWhenVoid and no-trump max hands").
Branch: `phase-14-default-ruleset-update`.

## Criteria results

- PASS VC-1410, VC-1411, VC-1412, VC-1423 (+1420..1426 engine side):
  `pnpm vitest run --project node tests/unit/engine/void-and-no-trump.test.ts` -> 35 tests pass.
  `pnpm vitest run --project node tests/unit/engine/play.test.ts` -> 15 pass (unchanged).
- PASS VC-1427: `pnpm vitest run --project node tests/unit/score/no-trump.test.ts` -> 2 tests pass
  (combined run of the two new files: 37 tests).
- PASS old behavior intact: `pnpm test` -> 125 files pass, 1 skipped, 2122 tests; no existing test
  file modified (`git status`: only `src/engine/{engine,play}.ts` modified plus new files).
  `tests/unit/engine/golden.test.ts` untouched, `ENGINE_VERSION` still 1.
- PASS `pnpm typecheck && pnpm lint && pnpm test`.
- PASS artifacts written.

## Files

Added: `tests/unit/engine/void-and-no-trump.test.ts`, `tests/unit/score/no-trump.test.ts`,
`specs/14-default-ruleset-update-plan-artifacts/iterations/02-engine-behavior.md`.
Changed: `src/engine/engine.ts` (dealHand, import `maxCardsPerPlayer`), `src/engine/play.ts`
(void branch), artifacts `CONTEXT.md`, `DECISIONS.md`. Deleted: none.

## Deviations

- `src/engine/trick.ts` and `src/engine/view.ts` needed no change (Iteration 1 already made them
  null-safe; hand-completed/completedHands carry null through `hand.trumpSuit`).
- VC-1426: the no-leak API oracle was not extended; the unit test checks `tableViewFor` for every
  seat and the spectator across a full max hand (N = 3 has 1 stock card, N = 4 none) and that the
  serialized view never contains the stock card. Existing `tests/api/no-leak.test.ts` still passes.
- VC-1420/1421 use a synthetic new-style sequence (`1..max, max, max..1` via range/repeat/'max')
  and the legacy plan (hand 0 is a max hand).

## Gotchas

- `tableViewFor` takes `'spectator'`, not `null`.
- Spanish deck card ids: use `2O 7E 5C` style (no 9s).
- `rulesWith` in `tests/unit/engine/helpers.ts` reads `getPreset`; do not use it for old values
  after Iteration 4.

## For the next iteration

- Engine is done; presets are still the old values, `GENERATOR_VERSION` is 1.
- Iteration 3: datagen null handling tests; a no-trump hand now really occurs only with synthetic
  rules (`noTrumpOnMaxHand: true`), e.g. `synthetic()` pattern in
  `tests/unit/engine/void-and-no-trump.test.ts` (clone `LEGACY_PRESETS['argentina-fidepo']`).
- Golden literals untouched.
