# Iteration 1: `--record plays` generator mode

Commit: see `git log` (message "Add --record plays generator mode for card-play training data").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2002 run | `pnpm generate-data run --run-id t-plays --players 3 --games 2 --record plays --out <scratchpad>/t1 --strategies random,random,random` | PASS: exit 0, 1938 decisions rows, all `decision_type = play`, no `hidden_*` key, `hand_points` and `won_this_trick` non-null (checked with python over the shard) |
| VC-2002 bad value | same with `--record nope` | PASS: stderr `generate-data: --record must be all, bids or plays`, exit 1, no run directory created |
| VC-2002 resume | same run id with `--record all` | PASS: exit 1, `generate-data: run "t-plays" has a different record` |
| validate | `pnpm generate-data validate --run-id t-plays --out <scratchpad>/t1` | PASS: exit 0, prints `record: plays` and `made-bid rate: 17.6%` |
| VC-2024 first half | unit test `record-plays.test.ts` (schema has no `hidden_*`, strict schema rejects them; CLI rows have none) | PASS |
| typecheck / lint | `pnpm typecheck && pnpm lint` | PASS |
| datagen tests | `pnpm vitest run tests/unit/datagen` | PASS: 15 files, 206 tests |
| Artifacts | CONTEXT.md, DECISIONS.md (D-001..D-004), this file | PASS |

## Files
- Changed: `scripts/datagen/{constants,args,game,labels,recorder,schema,validate}.ts` (`labels.ts` is not in the plan's Touches list; one-line change so `plays` rows pass the play-row/event count check, with `record` undefined treated as `all`), `tests/unit/datagen/{manifest,record-bids,no-trump}.test.ts` (version/error-text pins).
- Added: `tests/unit/datagen/record-plays.test.ts`, the artifact directory, and the previously untracked `specs/20-split-play-model{,-plan,.review}.md`.
- Not touched: `manifest.ts`, `run.ts`, `report.ts` (already generic over `RecordMode`; the `record` enum in `ManifestSchema` was widened in `schema.ts`).

## Deviations
- `labels.ts` edited though not listed (see above). No other deviation.

## Gotchas
- `step` counts all decisions, so `plays` rows start at a non-zero step per hand (D-001).
- Generator-3 datasets are refused by `run`/`validate` now.
- A temp-dir `--out <dir>` writes `<dir>/<run-id>/shards/*.jsonl.gz` plus `manifest.json`.

## For the next iteration
- Iteration 2 does not touch the generator. Iteration 3 runs: `pnpm generate-data run --run-id play1-<n>p --players <n> --games 10000 --shard-size 1000 --record plays --strategies <S>`; runs are tagged `generator_version: 4`, `params.record: plays`, default output `.data/datasets/<run-id>/`.
- A composite such as `tree-bid-v3+plan-play-v1-explore` is accepted by `--strategies` once registered (Iteration 2); the replay check re-runs the strategies, so explore rng use must be deterministic from the game seed.
