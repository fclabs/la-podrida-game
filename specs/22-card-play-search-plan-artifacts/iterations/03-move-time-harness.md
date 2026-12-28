# Iteration 3: move-time measurement harness

## Result
`GameService` takes `aiStrategy`; `scripts/measure-move-time.ts` measures the human move time.
All criteria pass.

## Criteria (Node 24.24.0)
| Criterion | Result | Command |
|---|---|---|
| Default seating unchanged; injected strategy stored / ignored | PASS | `pnpm vitest run tests/unit/service/ai-strategy-override.test.ts` (8 passed) |
| `--games 2` twice: same samples and scores | PASS | `pnpm tsx scripts/measure-move-time.ts --games 2`, twice: 194 samples both; stderr scores identical (`diff`) |
| typecheck, lint, test | PASS | `pnpm typecheck && pnpm lint && pnpm test` (2,787 passed, 4 skipped) |

## Files
- Changed: `src/service/game-service.ts`
- New: `scripts/measure-move-time.ts`, `tests/unit/service/ai-strategy-override.test.ts`

## Command and output format
```
pnpm tsx scripts/measure-move-time.ts [--games 20]
```
stdout (one run of 20 games at the provisional `ROLLOUT_WORK_V3 = 10_000`, M1 Max, load 1.1 to 3.6):
```
games: 20
samples: 1940
p50 ms: 32.0
p95 ms: 50.0
max ms: 91.3
ROLLOUT_WORK_V3: 10000
node: v24.24.0
```
stderr: `game <i>: final scores <seat 0> … <seat 5>`, one line per game.
Exit 0 = measured, 1 = failed, 2 = bad flag. About 70 s for 20 games at this budget.

## Deviations
None from the plan's scope. Choices where the plan is silent: D-008, D-009.

## Gotchas
- The script reads the budget from `ROLLOUT_WORK_V3`; to measure a candidate, edit the constant.
- The script does not check a limit: compare `p95 ms` with 500 by hand.
- The same games are replayed only at the same budget: another `W` changes the AI cards.

## Decisions
D-008 and D-009 in `DECISIONS.md`.

## For the next iteration
- For each candidate `W`: `pnpm tsx scripts/measure-move-time.ts > <artifacts>/evaluation/move-time-<W>.txt`
  (scores go to stderr and stay out of the file). Add the `uptime` load to each file.
- Run time grows with `W`; at large candidates use a background command.
