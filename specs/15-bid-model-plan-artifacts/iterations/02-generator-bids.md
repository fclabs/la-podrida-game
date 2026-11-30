# Iteration 2: Generator: --record bids, play_mode, versions

Commit: see the orchestrator report. Message: `Phase 15 (2/11): generator --record bids, play_mode column, schema 2 / generator 3`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1510 (1,050 bid rows, no `hidden_`) | `pnpm vitest run tests/unit/datagen` (record-bids.test.ts) | PASS |
| VC-1511 (`play_mode` = `playMode(...)`, tobid, null for random) | same | PASS |
| VC-1512 (validate OK + `record: bids`; edited `hand_tricks_won` -> check 6, exit 1) | same | PASS |
| VC-1513 (different `--record` on resume) | same | PASS |
| VC-1514 (generator 2 and schema 1 manifests refused by run and validate) | same | PASS |
| VC-1515 (`--record maybe`) | same | PASS |
| VC-1516 (same params -> identical shard SHA-256) | same | PASS |
| FR-1515 (`--strategies baseline-v1,...` recorded) | same | PASS |
| Whole datagen suite | `pnpm vitest run tests/unit/datagen` | PASS (14 files, 195 tests) |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (146 files passed, 1 skipped) |
| Tiny bids run + validate by hand | command below | PASS (`status: OK`) |

## Files

Added: `tests/unit/datagen/record-bids.test.ts`, `specs/15-bid-model-plan-artifacts/iterations/02-generator-bids.md`.
Changed: `scripts/datagen/{args,constants,game,labels,manifest,recorder,report,run,schema,shard,validate}.ts`, `scripts/generate-data.ts` (usage comment), `CONTEXT.md`, `DECISIONS.md` (D-004, D-005).
Existing tests updated only for changed values: `args.test.ts` (default `record: 'all'`), `manifest.test.ts` (params `record`, versions 2/3), `run.test.ts` (params `record` in two places), `schema.test.ts` (`play_mode` key and sample row), `validate.test.ts` (extra `record:` line shifts report line indexes; report format test), `no-trump.test.ts` (versions 3/2; the two spec-14 refusal messages now the FR-1514 line).

## Deviations

None from the plan. `ShardParams` and `PlayRecordedGameOptions` have `record` optional (default `all`) so existing callers and tests need no change; `RunOptions.record` is required.

## Gotchas

- An older manifest does not parse (no `params.record`); that is why the version check reads the raw JSON first (D-004).
- `validate` `bids` replay compares only `bid:` move ids; `step` has gaps in bids rows.
- Process-spawning tests need 120 s timeouts; BSD `sed -i` needs `''` (use Edit).

## For the next iteration

Bids-row column list and order (30 columns, JSON object order): `game_id, hand_index, step, seat, decision_type, cards_dealt, dealer, trump_card, trump_in_dealer_hand, your_hand, bids_so_far, tricks_won_so_far, current_trick, cards_played_this_hand, score_totals, trick_number, legal_move_ids, chosen_move_id, chosen_index, strategy, play_mode, policy_probs, explore, hand_bid, hand_tricks_won, hand_made, hand_points, won_this_trick, final_place, final_total`. In bids rows `decision_type` is always `bid`, `current_trick` is `[]`, `cards_played_this_hand` is `[]`, `trick_number` is 0, `won_this_trick` is null. `games` and `hands` rows are unchanged from spec 12 (`games.generator_version` is 3). Files: `shards/shard-NNNNN.{games,hands,decisions}.jsonl.gz` under `<out>/<run_id>/`, plus `manifest.json` (`schema_version` 2, `generator_version` 3, `params.record`).

Zod schemas in `scripts/datagen/schema.ts`: `PendingDecisionRowSchema`, `DecisionRowSchema` (record `all`), `BidDecisionRowSchema` (record `bids`), `OutcomeColumnsSchema`, `GamesRowSchema`, `HandsRowSchema`, `ManifestParamsSchema`, `ManifestSchema`.

`validate` output (stdout, only when checks pass; exit 0 only for `OK`):
```
validate: <id>  status: OK
record: <all|bids>
games: <g>  hands: <h>  decisions: <d>
decisions per game: mean <x.y>  min <m>  max <M>
made-bid rate: <x.y>%
average final total by seat: 0: <x.y>  1: ...
average final total by strategy: baseline-v1: <x.y>
bid histogram, <cards_dealt>: 0:<n> 1:<n> ...
```
Errors (stderr, exit 1): `generate-data: --record must be all or bids`; `generate-data: run "<id>" has a different record`; `generate-data: run "<id>" was written by schema <s>/generator <g>; this build needs 2/3`; failed checks `generate-data: validate: check <n> (<name>): ...`.

Tiny bids run for Python tests:
`OUT=$(mktemp -d); pnpm generate-data run --run-id t --preset argentina-fidepo --players 5 --games 20 --shard-size 10 --record bids --strategies baseline-v1,baseline-v1,baseline-v1,baseline-v1,baseline-v1 --workers 1 --out $OUT` (about 1 s, 2100 decision rows, 2 shards). Note `validate`'s report on this run is the proof that rows equal `n_players x n_hands` per game (105 rows per 5-player game).
