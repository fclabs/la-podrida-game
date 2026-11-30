# Iteration 7: `pnpm eval-plays`

Commit: see the final report. Message: `Spec 17 iteration 7: pnpm eval-plays paired evaluation`.

STATUS: COMPLETE.

## Criteria

| Criterion | Command / evidence | Result |
|---|---|---|
| VC-1750 run | `pnpm eval-plays --players 5 --games 200 --seed-prefix t` -> both preset blocks in order, then `gate: not evaluated (partial run)` and FR-1753 line (+4.7 pp, met); exit 0 | PASS |
| VC-1750 interval | `tests/unit/scripts/eval-plays.test.ts`: diffs 1,2,6 -> mean 3 +- 1.96 sqrt(7)/sqrt(3) | PASS |
| VC-1750 args | `--players 7`, `--games 0`, `--preset nope`, `--foo`: exit 1, 1 stderr line, 0 bytes stdout (CLI and unit test) | PASS |
| VC-1754 | `pnpm eval-plays --players 3 --games 100 --seed-prefix s` twice: raw outputs differ only in the timing column; diff after the mask is empty | PASS |
| package.json | `git diff package.json`: only the `eval-plays` script line | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (typecheck, lint; test: 164 files passed, 2 skipped; 2,581 tests passed, 33 skipped) |

## Hands off

- Flags: `--preset`, `--players`, `--games`, `--seed-prefix` (see CONTEXT.md).
- Stats: no new helper; `pairedDifference` from `scripts/eval-bids.ts`, `percentile` from `scripts/lib/stats.ts`.
- Mask: `sed -E 's/[0-9]+\.[0-9][0-9] \/ [0-9]+\.[0-9][0-9]$/T/'` (timing is the last column).
- Runtime per cell at `--games 100` (3 jobs concurrent): argentina 220/168/119/90 s (3-6p), spain 82/84/71/54 s; total 887 s -> defaults about 2.5 h.

## Files

New: `scripts/eval-plays.ts`, `tests/unit/scripts/eval-plays.test.ts`. Changed: `package.json` (script line), `CONTEXT.md`, `DECISIONS.md` (D-011, D-012), this record.

## Deviations

None. Spain p50 can print `0.00` (many single-move calls); to-bid-v1 baseline p50/p95 is 0.00 (microseconds).

## For the next iteration

Defaults cost about 2.5 h at `ROLLOUT_WORK = 4000`; retuning scales it. Sample at 200 games, 5p: made-bid +4.7 pp, points +9.9 (CI lower > 0) for argentina. Run the full evaluation in the background; output streams per cell.
