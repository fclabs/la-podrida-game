# Iteration 3: launch data generation

Commit: see `git log` (message "Launch play-decision data generation for the split card-play model (artifacts only)").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2003 (start), smoke | `pnpm generate-data run --run-id play1-smoke --players 3 --games 20 --shard-size 10 --record plays --strategies S,S,S --out <datasets>` then `pnpm generate-data validate --run-id play1-smoke --out <datasets>` (frozen copy) | PASS: exit 0, `status: OK`, `record: plays`, made-bid rate 48.6 % (20 games, 700 hands, 19,380 rows) |
| Four runs launched, growing first shard | launcher in `evaluation/data-recipe.md`; `ls <datasets>/play1-<n>p/shards` | PASS: 13 min after launch each run has a manifest and completed shards (3p: 1, 4p: 2, 5p: 3, 6p: 5) plus growing `.tmp` shards |
| Live repo has only artifact changes | `git status --short` | PASS (only the artifact dir) |
| Artifacts | CONTEXT.md, DECISIONS.md (D-007), evaluation/data-recipe.md, this file | PASS |

## Launched
Frozen copy `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src/`, datasets `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/`, runs `play1-3p`..`play1-6p`, `--workers 2` each, started 2026-12-13 13:09:33 -03, pnpm PIDs 64854 (3p), 64857 (4p), 64860 (5p), 64865 (6p). Exact commands: `evaluation/data-recipe.md`.
Hands-off: complete only when `pnpm generate-data validate --run-id play1-<n>p --out <datasets dir>` passes for all four (from the frozen copy).

## Files
- Added: this record, `evaluation/data-recipe.md`. Changed: CONTEXT.md, DECISIONS.md. No repository source changed. Outside the tree: the frozen copy and datasets.

## Deviations
- First launch attempt failed at once (`setsid` missing on macOS; logs were overwritten by the second launch with perl setsid; no data was produced by it). No other deviation.

## For the next iteration
- Iterations 4-10 do not need the data; Iteration 11 (extract) must wait for all four validates to pass. Do not run `pnpm generate-data` from the live tree against this dir. Datasets are about 35 MB of decisions per 3p shard (10 shards per run).
