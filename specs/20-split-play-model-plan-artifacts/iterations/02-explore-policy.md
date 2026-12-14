# Iteration 2: `plan-play-v1-explore` policy

Commit: see `git log` (message "Add plan-play-v1-explore play policy for training-data generation").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2001 | `pnpm vitest run tests/unit/players/plan-play-explore.test.ts` | PASS: 7 tests (stub 0,k; stub 99 vs copy-after-draw; one move reads no rng; 10,000-draw share within 5-10%), 9 s |
| VC-2000 (partial) | `pnpm vitest run tests/unit/players/registry.test.ts` | PASS: new registry assertions (four-name list, composite resolves, `tree-bid-v3+nope` throws UnknownStrategyError) |
| Goldens / STRATEGY_NAMES untouched | `git diff --stat -- tests/fixtures` (empty) and `STRATEGY_NAMES` assertion unchanged | PASS: `git diff --stat -- tests/fixtures` empty; STRATEGY_NAMES assertion unchanged |
| typecheck, lint, players tests | `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/players` | PASS: typecheck + lint clean; vitest players 24 files, 244 passed, 2 skipped (352 s) |
| Artifacts | CONTEXT.md, DECISIONS.md (D-005, D-006), this file | PASS |

## Files
- Added: `src/players/policies/plan-play-explore.ts`, `tests/unit/players/plan-play-explore.test.ts`, this record.
- Changed: `src/players/registry.ts` (import, `PLAY_POLICIES` appended last), `tests/unit/players/registry.test.ts`, `tests/unit/players/plan-play.test.ts` and `tests/unit/players/to-bid-composition.test.ts` (pinned name list), CONTEXT.md, DECISIONS.md.

## Deviations
- `plan-play.test.ts` and `to-bid-composition.test.ts` were edited though not listed in Touches: both pinned `PLAY_POLICY_NAMES` to three names and would fail (D-006).

## Gotchas
- rng-copy rule (D-005): compare against `plan-play-v1` on a copy taken after the explore draw, in both the equality check and the statistic.
- The policy calls `planPlayPolicy.choose` directly, so it also inherits its `playedTricks === null` fallback to `to-bid-v1`.
- The statistic test runs plan-play-v1 twice per draw over 10,000 draws (tens of seconds; 120 s timeout).

## For the next iteration
- Iteration 3 can use `--strategies` with `tree-bid-v3+plan-play-v1-explore` (resolves now). The replay check needs determinism: the policy reads only the seat rng, so it is deterministic from the game seed.
- Hands-off facts: policy name `plan-play-v1-explore`, factory `createPlanPlayExplorePolicy`, `EXPLORE_PLAY_PERCENT = 10`, `PLAY_POLICY_NAMES` so far `['to-bid-v1','plan-play-v1','plan-play-v2','plan-play-v1-explore']` (later iterations append, never reorder).
