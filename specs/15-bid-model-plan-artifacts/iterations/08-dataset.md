# Iteration 8: Generate and validate the 1,000,000-game dataset (operational)

Commit: see the orchestrator report (message `Phase 15 (8/11): generate and validate the 1,000,000-game dataset (artifacts only)`). Artifacts only; `git status` showed no other tracked change.

STATUS: COMPLETE. This replaces the record of the first attempt (stopped at a 1,000-game single-shard pilot that overstated duration; see Gotchas).

## Environment

`sysctl -n hw.ncpu` = 10; `node -v` = v26.13.1 (repo wants >=24 <25; pnpm WARN, harmless); `git rev-parse HEAD` = a08aa6e250d2aa7286045fa2d3effe0a839bc8da. The machine was NOT idle: other sessions were running (load average 7.5 at start, 12-30 during the full runs), so all durations are inflated relative to a quiet machine.

## Commands

Per count n (3..6, `<s>` = `baseline-v1` repeated n times, comma separated), run id `pilot-<n>p` with G=10000, then `bid-<n>p` with G=250000:
`pnpm generate-data run --run-id <id> --preset argentina-fidepo --players n --games G --shard-size 1000 --record bids --strategies <s> --replay-every 100`, then `pnpm generate-data validate --run-id <id>`. Default workers (10). Counts ran one after another, never concurrently. Logs: `.data/logs/<id>.run.log`, `.data/logs/<id>.validate.log`. Bytes = sum of all file sizes in the run dir (`find ... stat -f %z`); `size:` in the run summary agrees (MB = 10^6).

## Pilot (FR-1523: 4 x 10,000 games, 10 shards, default workers)

All four `validate`: `status: OK`.

| count | duration | bytes | decision rows | made-bid |
|---|---|---|---|---|
| 3 | 109.8 s | 44,370,185 | 1,050,000 | 29.8 % |
| 4 | 85.2 s | 41,891,095 | 1,080,000 | 42.4 % |
| 5 | 67.2 s | 37,945,992 | 1,050,000 | 49.6 % |
| 6 | 57.2 s | 34,875,766 | 1,020,000 | 54.4 % |
| sum | 319.4 s | 159,083,038 | | |

Projection x 25: 7,985 s = 2.22 h (limit 8 h) and 3.98 GB (limit 25 GB): WITHIN, so the full runs started. Pilot dirs deleted after recording.

## Full runs (VC-1520, VC-1517)

All four: 250 complete shards, 250,000 games, `validate` printed `status: OK`, no skipped or failed shards.

| run | duration | bytes | hands | decision rows | made-bid | bytes/game |
|---|---|---|---|---|---|---|
| bid-3p | 2,975.6 s | 1,109,262,310 | 8,750,000 | 26,250,000 | 29.8 % | 4,437 |
| bid-4p | 2,171.6 s | 1,046,998,401 | 6,750,000 | 27,000,000 | 42.4 % | 4,188 |
| bid-5p | 1,602.5 s | 948,651,494 | 5,250,000 | 26,250,000 | 49.6 % | 3,795 |
| bid-6p | 1,332.4 s | 871,827,133 | 4,250,000 | 25,500,000 | 54.4 % | 3,487 |
| total | 8,082.1 s = 2.245 h | 3,976,739,338 = 3.98 GB | 25,000,000 | 105,000,000 | | |

Games sum to 1,000,000. NFR-1500 (<= 8 h): PASS (2.245 h, despite a loaded machine). NFR-1501 (<= 25 GB): PASS (3.98 GB). The actual duration was 1.01x the pilot projection (8,082 vs 7,985 s). `decisions per game`: 105 / 108 / 105 / 102 (min = max). FR-1522 (Should): 3p made-bid is 29.8 %, just BELOW the 30 % lower bound; 4p, 5p, 6p are inside 30-70 %. Recorded, does not block (pilot 3p was also 29.8 %, so it is stable).

## Resume experiment (VC-1521)

Throwaway 2-shard 5-player run, id `resume-x`, 2,000 games, same flags as above. (1) Uninterrupted with default workers: 47.8 s, shard hashes saved. Directory deleted. (2) Same command with `--workers 1` (shards serial), killed with `pkill -9 -f "run-id resume-x"` as soon as the manifest showed 1 `complete` shard (the other `pending`). (3) Re-ran the identical command: `shards: 2 complete (1 skipped, 0 failed)`, 43.2 s; `validate` `status: OK`. The 6 `sha256` values (3 tables x 2 shards) are IDENTICAL to those of the uninterrupted run: PASS. Throwaway runs deleted.

## Criteria

| Criterion | Result |
|---|---|
| FR-1523 projection within NFR-1500/1501 | PASS: 2.22 h, 3.98 GB (pilot commands above) |
| VC-1520 4 x 250 shards, validate OK, 1,000,000 games | PASS (`pnpm generate-data validate --run-id bid-<n>p` x 4) |
| FR-1522 made-bid 30-70 % | 3 of 4 inside; bid-3p 29.8 % (Should, not blocking) |
| VC-1517 actual totals | PASS: 2.245 h, 3.98 GB |
| VC-1521 kill and resume | PASS (hashes identical) |
| Pilot and throwaway dirs deleted | done; `.data/datasets` holds only `bid-{3,4,5,6}p` |
| Only artifacts changed | yes (`git status` showed only the artifact dir) |

## Deviations

Commit message follows the orchestrator's instruction ("generate and validate") rather than the plan's "record". No DECISIONS.md entry (no real decision).

## Gotchas

- First attempt (single 1,000-game shard pilots, one worker) projected 14.3 h; at the parallelism of the full runs the projection is 2.2 h. FR-1523/VC-1517 were corrected to 10,000-game pilots.
- The run id is part of the game seeds: runs with different ids and equal parameters have different shard hashes. A first resume attempt compared `resume-ref` with `resume-kill` and saw all hashes differ (not a resume fault); the valid experiment reuses ONE run id (uninterrupted run, delete, killed and resumed run).
- Killing needs `--workers 1` (otherwise both shards finish together).
- Machine load from other sessions inflated durations.

## For the next iteration

Iteration 9: `uv run bid-model extract --run-id bid-3p --run-id bid-4p --run-id bid-5p --run-id bid-6p --out <dir>` (reads `.data/datasets`, verifies every shard SHA-256 first; 105,000,000 bid rows in all; `natural` rows are sampled down to `--max-rows` 10,000,000 by default). Pass the same four ids as `--run-id` to `train`. Disk used by the dataset: 3.98 GB. bid-3p made-bid 29.8 % is a note for the report only.
