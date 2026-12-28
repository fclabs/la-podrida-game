# Iteration 4: choose and freeze the budget

## Result
`ROLLOUT_WORK_V3 = 320_000`, frozen, with a 50-decision golden fixture. All criteria pass.

## Measurements (M1 Max, Node 24.24.0, run one at a time)
| W | p95 3p | p95 4p | p95 5p | p95 6p | move p50 | move p95 | move max | tune wall |
|---|---|---|---|---|---|---|---|---|
| 10,000 | 5.62 | 5.43 | 5.40 | 5.43 | 32.8 | 51.0 | 96.3 | 453 s |
| 20,000 | 10.81 | 10.83 | 10.92 | 10.79 | 36.0 | 63.0 | 126.4 | 566 s |
| 40,000 | 14.60 | 15.68 | 18.71 | 20.17 | 48.8 | 102.4 | 194.6 | 759 s |
| 80,000 | 19.72 | 21.45 | 23.66 | 25.13 | 60.0 | 141.9 | 233.5 | 1,049 s |
| 160,000 | 31.31 | 33.63 | 37.20 | 39.56 | 75.0 | 203.7 | 357.9 | 1,433 s |
| 320,000 | 50.90 | 49.30 | 51.18 | 54.30 | 78.8 | 249.6 | 622.5 | 1,818 s |

Times in ms. Tune p95 is the candidate's decision time (limit 100); move p95 is one human move
(limit 500). 1-minute load at the start of each run was 1.1 to 2.1 (5-minute load 4.1 before the
first run, from earlier activity). Each file records `uptime` before and after.

## Criteria
| Criterion | Result | Command |
|---|---|---|
| VC-2217 | PASS | the commands in the headers of `evaluation/*.txt`: 320,000 passes both limits; no larger candidate |
| VC-2215 | PASS | `pnpm vitest run tests/unit/players/plan-play-v3-golden.test.ts` (2 passed) |
| NFR-2204 | PASS | `pnpm test:sim`: 595 s wall, 10,007 passed (baseline 597 s); load 1.5 to 2.2 |
| typecheck, lint, test | PASS | `pnpm typecheck && pnpm lint && pnpm test` (2,789 passed, 4 skipped; 369 s) |

## Files
- New: `tests/unit/players/plan-play-v3-golden.test.ts`, `tests/unit/support/plan-play-v3-golden.ts`,
  `tests/fixtures/plan-play-v3-golden.json`, `evaluation/` (12 files)
- Changed: `src/players/policies/plan-play-v3.ts` (constant and its comment),
  `tests/unit/players/plan-play-v3.test.ts` (VC-2205)

## Deviations
- `plan-play-v3.test.ts` is not in the planned Touches: VC-2205 asserted the provisional 10,000.
- Golden sampling differs from the earlier recorders (D-011).

## Gotchas
- Regenerating the fixture needs two commands (see the test header): the `UPDATE_GOLDEN_V3=1` run,
  then `prettier --write` on the fixture, or `pnpm lint` fails.
- The 2,048-deal cap binds often at large budgets, so decision time grows more slowly than `W`.
  In real hands `W / (L x R)` stays above 32 at 320,000, so the lower clamp is never reached.
- The move-time maximum (622.5 ms) is above 500 ms; the limit is on p95.

## Decisions
D-010 and D-011 in `DECISIONS.md`.

## For the next iteration
- Gate-run time estimate: the 1-worker tune run at 320,000 played 400 games in 1,818 s, so 4,000
  games are about 18,200 s (5 h) serial. With `--workers 8` expect **about 45 to 60 minutes**,
  assuming a 5x to 7x speed-up on the 10-core machine (not measured at this budget); even a 2x
  speed-up is about 2.5 h, well inside NFR-2203's 12 h.
- Decision times printed by the gate run include worker contention; NFR-2201 evidence is the tune
  file.
- The smoke run of Iteration 5 (`--games 5 --workers 8`) takes about 2 minutes or less.
