# CONTEXT: spec 20 split-play-model (state after Iteration 1)

## 1. Current state
- Iteration 1 done: the data generator has a `--record plays` mode (play decisions only, no oracle columns).
- Not yet built: `plan-play-v1-explore` (Iter 2), data runs (Iter 3), features TS/Python (Iter 4-5), extract/train/export (Iter 6-8), TS model + policies (Iter 9+), eval-plays gate, seating.
- Seated strategy is unchanged: `tree-bid-v3+plan-play-v1` for `argentina-fidepo`.

## 2. File map (generator, all under `scripts/datagen/`)
- `constants.ts`: `SCHEMA_VERSION = 2`, `GENERATOR_VERSION = 4`, `RECORD_MODES = ['all','bids','plays']`, `RecordMode`.
- `args.ts`: `--record` validated against `RECORD_MODES`; error `--record must be all, bids or plays` (CLI prefixes `generate-data: `).
- `recorder.ts`: `createRecorder(state, record)`; `plays` and `bids` rows omit `hidden_*`; `step` counts every decision (bid and play), so play-only rows start at step = number of bids of that hand.
- `game.ts`: `recordsMove(record, id)` selects which move ids are recorded (`bids`: `bid:*`, `plays`: the rest); used by check 3 and by `replayAgainst` (FR-1213 replay compares only the recorded kind).
- `labels.ts`: `buildTables` fills outcome labels; the play-row/event count check is skipped only for `bids`.
- `schema.ts`: `PendingDecisionRowSchema`, `DecisionRowSchema`, `BidDecisionRowSchema`, `PlayDecisionRowSchema`, `ManifestSchema` (`params.record` enum `all|bids|plays`).
- `validate.ts`: picks the row schema by record mode; expected decisions per game = `n_players * (bids + plays)` with bids = 0 for `plays`, plays = 0 for `bids`.
- `report.ts`: prints `record: <mode>` and the made-bid rate (from `hands` rows, so it works for `plays`).
- `manifest.ts` / `run.ts`: unchanged; resume guard `options.record !== params.record` -> error `run "<id>" has a different record`; manifests with `generator_version` below 4 are refused (`written by schema S/generator G; this build needs 2/4`).
- Tests: `tests/unit/datagen/record-plays.test.ts` (new), `record-bids.test.ts`, `manifest.test.ts`, `no-trump.test.ts` (version pins updated).

## 3. Public interfaces
- `RECORD_MODES = ['all','bids','plays']`; `type RecordMode = 'all' | 'bids' | 'plays'`.
- Error text (stderr, exit 1, nothing written): `generate-data: --record must be all, bids or plays`.
- `GENERATOR_VERSION = 4` (runs from Iteration 3 on are tagged `generator_version: 4`).
- `PlayDecisionRowSchema` (`scripts/datagen/schema.ts`): `DecisionRowSchema` minus `hidden_hands`, `hidden_stock_left`, with `decision_type` fixed to `'play'`; columns keep `DecisionRowSchema` order.
- Play-only run command shape (spec 20 section 7.4):
  `pnpm generate-data run --run-id play1-<n>p --players <n> --games 10000 --shard-size 1000 --record plays --strategies <S>` where `<S>` is `n` comma-separated strategy names; `--out <dir>` overrides the dataset directory.
- Output location: `<out>/<run-id>/manifest.json` and `<out>/<run-id>/shards/shard-NNNNN.{games,hands,decisions}.jsonl.gz`; default `<out>` is `.data/datasets` (git-ignored). Verified for a temp dir: `--out /private/tmp/.../t1` wrote `t1/t-plays/...`.
- `pnpm generate-data validate --run-id <id> --out <dir>` prints `validate: <id>  status: OK`, `record: plays`, ..., `made-bid rate: X.X%`.

## 4. Conventions and invariants
- Released names and behaviors are frozen (spec 20 BR-2001, BR-2007); `plan-play-v1`, `to-bid-v1`, `tree-bid-*` are not touched.
- Play rows carry the labels of `DecisionRowSchema`: `hand_bid`, `hand_tricks_won`, `hand_made`, `hand_points` (training label `y`), `won_this_trick` (boolean for play rows), `final_place`, `final_total`.
- `trump_card` null iff the hand has no trump (BR-2002); regime in extraction is derived from it.
- `src/players` must not import `src/engine`, `src/score`, `src/service`.
- Tests that spawn the CLI use `tests/unit/datagen/helpers.ts` (`runCli`, `makeTempDir`).

## 5. Commands
- `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/datagen` (about 1 min for the datagen tests).
- Temp-dir run: `pnpm generate-data run --run-id t-plays --players 3 --games 2 --record plays --out <dir> --strategies random,random,random` then `pnpm generate-data validate --run-id t-plays --out <dir>`.
- Use the scratchpad `/private/tmp/claude-501/s/046201403087/scratchpad` for temp dirs.

## 6. Known gaps
- Everything from Iteration 2 on (see section 1).
- A 3-player, 2-game random-strategy plays run yields 1938 decision rows (969 per game); the made-bid rate there (17.6%) is not meaningful for FR-2003 (random strategies).
