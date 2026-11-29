# Iteration 8: Dataset run (operational) - INCOMPLETE

Commit: see the orchestrator report. Message: `Phase 15 (8/11): record the 1,000,000-game dataset run (artifacts only)`.

STATUS: NOT COMPLETE. Stopped at the pilot projection (plan Interpretation 8, FR-1523). The four full runs and the resume experiment were NOT run.

## Environment

`sysctl -n hw.ncpu` = 10; `node -v` = v26.13.1 (repo wants >=24 <25, pnpm prints a WARN); `git rev-parse HEAD` = 19aeda193d6f7c083a29484371912c5584c9fd4c. Load average at start about 5.3 (other sessions on the machine; not perfectly idle), 1.6 later.

## Pilot (FR-1523)

Command per count n: `pnpm generate-data run --run-id pilot-<n>p --preset argentina-fidepo --players <n> --games 1000 --shard-size 1000 --record bids --strategies baseline-v1 x n --replay-every 100`, then `pnpm generate-data validate --run-id pilot-<n>p` (all four: `status: OK`, 1 complete shard).

| count | duration | bytes (sum of file bytes) | decision rows | made-bid rate | bytes/game |
|---|---|---|---|---|---|
| 3 | 72.2 s | 4,436,870 | 105,000 | 30.0 % | 4,437 |
| 4 | 57.1 s | 4,186,521 | 108,000 | 42.7 % | 4,187 |
| 5 | 42.8 s | 3,793,302 | 105,000 | 49.4 % | 3,793 |
| 6 | 34.3 s | 3,484,142 | 102,000 | 54.4 % | 3,484 |
| sum | 206.4 s | 15,900,835 | | | |

Projection (x 250): bytes 3.98 GB (limit 25 GB: within). Duration 51,600 s = 14.3 h (limit 8 h NFR-1500: EXCEEDED). By the literal FR-1523 rule the full runs must not start; they were not.

## Supplementary probe (not part of the plan)

A pilot of one 1,000-game shard uses a single worker, so the x 250 duration projection assumes serial execution, while the full run uses 10 workers. To give the orchestrator evidence I ran `pnpm generate-data run --run-id probe-3p ... --players 3 --games 10000 --shard-size 1000 ...` (10 shards, default workers): 10,000 games in 111.3 s, 44.4 MB. That is 11.1 s per 1,000 games versus 72.2 s serial (6.5x speedup). Scaling the 3p full run: 250 shards x 11.1 s = about 46 min; scaling the other counts by the pilot ratios gives about 2.2 h for all four. This is an estimate, not a FR-1523 pass.

## Criteria

| Criterion | Result |
|---|---|
| FR-1523 projection within NFR-1500 and NFR-1501 | FAIL on duration (14.3 h vs 8 h); bytes PASS (3.98 GB) |
| VC-1520 (4 x 250 shards, validate OK, 1,000,000 games) | NOT RUN |
| VC-1517 actual totals | NOT RUN |
| VC-1521 kill and resume | NOT RUN |
| Pilot dirs deleted | done (`.data/datasets/pilot-*` and `probe-3p` removed) |
| Only artifacts changed | yes |

## Decisions

None recorded in DECISIONS.md (stop is per Interpretation 8).

## For the next iteration

The orchestrator must decide: (a) accept that FR-1523's literal projection should be computed on a parallel pilot (10 shards) and restart Iteration 8 with the full runs, expected about 2.2 h total, about 4 GB; or (b) amend the spec/plan. Do not weaken thresholds without that decision. Resume is safe: rerun the same commands. Pilot made-bid rates (30.0, 42.7, 49.4, 54.4 %) are all within or at the edge of 30-70 % (3p is exactly 30.0 %, to be rechecked on the full run). Commands are in CONTEXT.md.
