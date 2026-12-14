# Iteration 15: seating decision

Commit: see `git log` ("Seat split-play-v1 for argentina-fidepo only if the gate is met (or record not seated)").

## Decision applied
Rule (FR-2043): seat `tree-bid-v3+split-play-v1` iff `gate.txt` has `gate: met` AND 6p candidate p95 <= 2 ms.
Evidence line: `gate: not met (FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]`; 6p p95 0.14 ms.
Outcome: NOT seated. `src/service/game-service.ts` unchanged; `tree-bid-v3+plan-play-v1` stays seated for argentina-fidepo, `random` elsewhere.

## Changes
- New `tests/unit/service/support/seating-rule.ts`: pure `expectedSeated(gateText)` and `seatingViolations(gateText, seated)`.
- New `tests/unit/service/seating-gate.test.ts`: real gate.txt vs what `createGame` seats; mutated copies ("gate: met" with 6p p95 2.5 ms, "gate: not met" with split seated) must produce violations.
- `tests/unit/service/seat-strategy.test.ts`: expected strategy derived from gate.txt (currently plan-play), VC-2022 test (no `plan-play-v1-explore` for any preset, 3-6 players; the service accepts 2-5 AIs), stored-game tests unchanged.

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2018 | `pnpm vitest run tests/unit/service/seat-strategy.test.ts` | PASS |
| VC-2026 | `pnpm vitest run tests/unit/service/seating-gate.test.ts` (includes mutated-text failure cases) | PASS |
| VC-2022 (2nd half) | test in seat-strategy.test.ts | PASS |
| Full | `pnpm typecheck && pnpm lint && pnpm test` | PASS (typecheck, lint, 186 files, 2741 tests) |

## Not run
`pnpm simulate --games 5 --players 3` and a full seated game: skipped because nothing is seated.

## Deviations
None. Helper placed in a test-support module (allowed by the task) so the mutated cases do not touch the real file.

## For the next iteration (16)
- Docs describe an UNSEATED policy: `split-play-v1` and `single-play-v1` registered, not seated; gate not met at every count; numbers in CONTEXT.md section 18; NFR-2001 holds (0.14 ms).
- Seated strategy to document: `tree-bid-v3+plan-play-v1` (argentina-fidepo), `random` (spain-ludoteka).
