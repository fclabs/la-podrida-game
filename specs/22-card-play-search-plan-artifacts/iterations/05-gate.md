# Iteration 5: gate run (end of release 1)

## Result
**`gate: met (FR-2213) [bid: tree-bid-v5-hybrid]`**. `plan-play-v3` is still seated nowhere. All
criteria pass.

## Candidate minus baseline, per player count (1,000 games each, 95 % intervals)
| Players | made-bid diff | points per game diff | v3 decision p50 / p95 ms (8 workers) |
|---|---|---|---|
| 3 | +6.4 pp [+5.8, +6.9] | +23.4 [+21.4, +25.3] | 31.46 / 59.71 |
| 4 | +4.8 pp [+4.2, +5.3] | +12.8 [+11.2, +14.3] | 32.50 / 59.38 |
| 5 | +4.0 pp [+3.5, +4.5] | +8.2 [+7.1, +9.2] | 34.45 / 62.07 |
| 6 | +2.6 pp [+2.1, +3.1] | +4.2 [+3.4, +5.0] | 36.78 / 66.36 |

## Gate run
Once, no restart, stderr empty, exit 0. Node 24.24.0, M1 Max. **Wall time 2,709 s (45 min)**,
2026-12-27 23:44:55 to 2026-12-28 00:30:04 (-03). 1-minute load 1.8 at the start, 9.2 at the end.
```
pnpm eval-plays --mode head-to-head --preset argentina-fidepo --bid tree-bid-v5-hybrid \
  --baseline plan-play-v1 --candidate plan-play-v3 --games 1000 --seed-prefix gate-h2h-v3 --workers 8
```

## Simulate ratio (VC-2221)
`pnpm simulate --players 5 --games 1000 --strategy <s>`, one at a time, before the gate run:
`tree-bid-v1+plan-play-v1` 322.74 s, `tree-bid-v1` 56.74 s wall: **ratio 5.69** (5.75 by the printed
durations 322.0 / 56.0). Limit 6.

## Criteria
| Criterion | Result | Command |
|---|---|---|
| Smoke (all counts, other prefix) | PASS | gate command with `--games 5 --seed-prefix smoke-h2h`: exit 0, 25 s, `not evaluated (partial run)` |
| VC-2218 | PASS | `cat evaluation/gate.txt`: bid, 1,000 games at 3..6, prefix in the echoed command, one `gate:` line |
| NFR-2203 (≤ 12 h) | PASS | 2,709 s |
| VC-2219 | PASS | `pnpm vitest run tests/unit/service/seating-gate-v3.test.ts` (8 passed) |
| VC-2220 | PASS | `grep -rn "plan-play-v3\|aiStrategy\|DEFAULT_AI" src app scripts`: the default is `plan-play-v1`; only the measurement script injects v3, into a temporary store; `docs/deployment.md` §5 states the order |
| VC-2221 (≤ 6) | PASS | 5.69 |
| typecheck, lint, test | PASS | `pnpm typecheck && pnpm lint && pnpm test` (2,797 passed, 4 skipped; 361 s) |

The first run of the last command failed at lint (prettier on the new test file); it passed after
`prettier --write` on that file.

## Files
- New: `evaluation/gate.txt`, `tests/unit/service/seating-gate-v3.test.ts`,
  `tests/unit/service/support/seating-rule-v3.ts`
- Changed: `docs/deployment.md`

## Deviations
None.

## Decisions
D-012 and D-013 in `DECISIONS.md`.

## Next step
Report the verdict to the user; release 1 is ready for a pull request (not pushed or opened). After
release 1 is merged and deployed, Iteration 6 seats `plan-play-v3` if the user confirms.
