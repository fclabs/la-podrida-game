# Iteration 2: head-to-head evaluation and workers

## Result
`pnpm eval-plays` has `--mode head-to-head` and `--workers W`. All criteria pass.

## Criteria (Node 24.24.0)
| Criterion | Result | Command |
|---|---|---|
| VC-2210..2213 | PASS | `pnpm vitest run tests/unit/scripts` (116 passed) |
| Whole-table output unchanged | PASS | `pnpm eval-plays --players 3 --games 20 --seed-prefix doc` before and after (also with `--workers 4`), timing masked: identical |
| Head-to-head `--workers 1` = `4` | PASS | command below with `--games 4 --seed-prefix h2h`, timing masked: identical |
| typecheck, lint, test | PASS | `pnpm typecheck && pnpm lint && pnpm test` (2,779 passed, 4 skipped) |

## Files
- Changed: `scripts/eval-plays.ts`, `tests/unit/scripts/eval-plays.test.ts`
- New: `scripts/eval-plays-worker.ts`

## Command and output format
```
pnpm eval-plays --mode head-to-head --preset argentina-fidepo --bid tree-bid-v5-hybrid \
  --baseline plan-play-v1 --candidate plan-play-v3 --games 1000 --seed-prefix <p> --workers <W>
```
One block per player count (`--players` limits it), each followed by a blank line (values from a 4-game run):
```
preset: argentina-fidepo  players: 6  games: 4  mode: head-to-head  baseline: tree-bid-v5-hybrid+plan-play-v1
composite                       made-bid   pts/game        made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95
tree-bid-v5-hybrid+plan-play-v1 67.6 %     127.5           —                         —                         0.55 / 1.18
tree-bid-v5-hybrid+plan-play-v3 75.0 %     141.5           +7.4 pp [+1.8, +12.9]     +14.0 [+3.6, +24.4]       2.72 / 5.82
```
Then one line, only for this bid and pair:
`gate: met (FR-2213) [bid: tree-bid-v5-hybrid]` |
`gate: not met (FR-2213; failing: 3p, 6p) [bid: tree-bid-v5-hybrid]` |
`gate: not evaluated (partial run) [bid: tree-bid-v5-hybrid]`.

Errors: one `eval-plays: ...` line on stderr, exit 1. Flag errors print nothing on stdout. A worker
failure prints no gate line (blocks already finished stay on stdout).

## Deviations
None from the plan's scope. Choices where the spec is silent: D-005 to D-007.

## Gotchas
- `runCli` is async.
- The CLI entry guard also checks `isMainThread`, so importing `eval-plays.ts` in a worker never
  starts a run.
- Decision times measured with `W > 1` include contention: use `--workers 1` for NFR-2201.

## Decisions
D-005 to D-007 in `DECISIONS.md`.

## For the next iteration
- Iteration 4 tuning command: the one above with `--games 100 --seed-prefix tune-h2h --workers 1`.
  The p95 to check is the last number of the `+plan-play-v3` row in each block.
- At `W = 10_000`, 16 games (4 per count) took 18.8 s with 1 worker and 8.6 s with 4. Expect the cost
  to grow with `W`.
