# Iteration 1: Artifact directory and `tree-bid-v3-explore`

## Criteria results
- PASS: VC-1801/VC-1802: `pnpm vitest run tests/unit/players/tree-bid-v2-explore.test.ts tests/unit/players/registry.test.ts tests/unit/players/tree-bid-v3-explore.test.ts` (3 files, 16 tests passed). Also with `to-bid-composition.test.ts` and `tree-bid-v1.test.ts`: 5 files, 48 passed, 2 skipped.
- PASS: `tree-bid-v2-explore` unchanged: `tests/unit/players/tree-bid-v2-explore.test.ts` not modified, passes.
- PASS: `pnpm typecheck` (exit 0), `pnpm lint` (eslint + prettier, clean).
- PASS: `pnpm vitest run tests/unit/players`: 19 files passed, 193 tests passed, 2 skipped (about 6 min).
- PASS: artifacts: `CONTEXT.md`, `DECISIONS.md` (D-001), this record.

## Commit
SHA: see `git log -1` (message `Spec 18: tree-bid-v3-explore data strategy`).

## Files
Added: `tests/unit/players/tree-bid-v3-explore.test.ts`; `specs/18-bid-model-v4-plan-artifacts/{CONTEXT.md,DECISIONS.md,iterations/01-explore-v3.md}`; spec files `specs/18-bid-model-v4.md`, `.review.md`, `-plan.md` (previously untracked).
Changed: `src/players/strategies/explore-q-bid.ts` (optional `name`), `src/players/registry.ts` (`tree-bid-v3-explore` registered last in `STRATEGIES`), `tests/unit/players/registry.test.ts`, `tests/unit/players/to-bid-composition.test.ts`, `tests/unit/players/tree-bid-v1.test.ts` (names lists).
Deleted: none.

## Deviations
- Two extra test files (`to-bid-composition.test.ts`, `tree-bid-v1.test.ts`) also pin `STRATEGY_NAMES`; the plan listed only `registry.test.ts`. Each got the one-line addition. Found by the first full `tests/unit/players` run (2 failures).

## Gotchas
- The v2 test does not force `EXPLORE_PERCENT`; the v3 test forces exploration with an rng whose `int(lo, hi)` returns 0 when `hi === 99` (explore) and 3 otherwise (offset +2).
- The 200 decisions are collected by playing seeded `tree-bid-v3` games for 3..6 players (`v3x-<n>-<i>`), not from the fixture file.
- The equidistant-tie test builds a legal-move list missing bid 1 (bids 0, 2, 3), target 1 via offset -1 and expects 0.
- `pnpm vitest run tests/unit/players` takes about 6 minutes; do not run two at once. Node here is 26 (engine warning only).
- Seats are never given `tree-bid-v3-explore`; only data generation uses it.

## For the next iteration
- Iteration 2 (features v3 TypeScript) depends only on this one structurally. Register new strategies in `registry.ts` then update the three pinned names lists.
- Iteration 8 can use `--strategies tree-bid-v3-explore+plan-play-v1,...` (composite resolves via `getStrategy`, covered by a 20-game test).
