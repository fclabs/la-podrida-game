# Iteration 1: the `plan-play-v3` policy

## Result
`plan-play-v3` registered with a provisional budget of 10,000. All criteria pass.

## Baseline (NFR-2204)
`pnpm test:sim` on the untouched tree (commit 6523e70), Node 24.24.0, M1 Max, load about 1.4 to 3:
**597 s wall**, 10,005 tests passed. After this iteration: 595 s, 10,007 tests.

## Criteria
| Criterion | Result | Command |
|---|---|---|
| VC-2201..2208 | PASS | `pnpm vitest run tests/unit/players` (311 passed, 2 skipped) |
| VC-2209 | PASS | `pnpm test:sim` (10,007 passed) |
| VC-2214 | PASS | goldens pass in `pnpm test`; `git diff --stat tests/fixtures` empty |
| VC-2216 | PASS | `plan-play-v3.test.ts`, "VC-2216 no new stored or returned field" |
| typecheck, lint, test | PASS | `pnpm typecheck && pnpm lint && pnpm test` (2,761 passed, 4 skipped) |

## Files
- New: `src/players/policies/plan-play-v3.ts`, `tests/unit/players/plan-play-v3.test.ts`
- Changed: `src/players/policies/plan-play-v2.ts` (optional `budget`), `src/players/registry.ts`,
  `tests/sim/spain-ludoteka.sim.test.ts`,
  `tests/unit/players/{to-bid-composition,registry,plan-play,play-models-shipped}.test.ts`,
  `tests/unit/scripts/eval-plays.test.ts`

## Deviations
Four test files outside the planned Touches list changed (`registry`, `plan-play`,
`play-models-shipped`, `eval-plays`): each depended on `plan-play-v3` not being registered (D-004).

## Gotchas
- With the old sentinel, `eval-plays.test.ts` did not fail quickly: it played a default-size
  evaluation with v3 and seemed to hang.
- The spec's "errors name plan-play-v3" is met by checks in the v3 module (D-002).

## Decisions
D-001 to D-004 in `DECISIONS.md`.

## For the next iteration
- Import from `@/src/players/policies/plan-play-v3`: `ROLLOUT_WORK_V3`, `rolloutBudgetV3`,
  `scoreCandidates`, `planPlayV3Policy`. The budget constant lives in that file.
- `eval-plays` already accepts `--candidate plan-play-v3` (whole-table mode), which is expensive:
  keep `--games` small in tests.
- Iteration 2 also edits `tests/unit/scripts/eval-plays.test.ts`; its unknown name is now `plan-play-v9`.
- `VC-2205` asserts `ROLLOUT_WORK_V3 === 10_000` and concrete K values: update it when Iteration 4
  freezes the budget.
