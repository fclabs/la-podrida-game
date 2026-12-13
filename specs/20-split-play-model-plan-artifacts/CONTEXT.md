# CONTEXT: spec 20 split-play-model (state after Iteration 7)

## 1. Current state
- Iteration 1 done: the data generator has a `--record plays` mode (play decisions only, no oracle columns).
- Iteration 2 done: play policy `plan-play-v1-explore` (10% uniform random legal card, else `plan-play-v1`) is registered.
- Iteration 3 done: the four data runs `play1-3p`..`play1-6p` were launched in the background from a frozen source copy (no repository source changed). See section 7.
- Iteration 4 done: TypeScript per-card play features (`src/players/features/play-features.ts`), see section 8.
- Iteration 5 done: Python per-card play features and the TS parity seed script, see section 9. `EXPECTED_GENERATOR_VERSION` in `ml/bid-model` is now 4 (D-012).
- Iteration 6 done: `play-extract` (regime, split, sampling), see section 10.
- Iteration 7 done: `play-train` (three value models + state-only baselines), see section 11.
- Not yet built: export (Iter 8), TS model + policies (Iter 9+), eval-plays gate, seating.
- Seated strategy is unchanged: `tree-bid-v3+plan-play-v1` for `argentina-fidepo`.

## 2. File map
Play policies (Iteration 2):
- `src/players/policies/plan-play-explore.ts`: `EXPLORE_PLAY_PERCENT = 10`, `createPlanPlayExplorePolicy()` -> `PlayPolicy` named `plan-play-v1-explore`.
- `src/players/registry.ts`: `PLAY_POLICIES` order is `to-bid-v1`, `plan-play-v1`, `plan-play-v2`, `plan-play-v1-explore` (explore appended last; later iterations append `split-play-v1`, `single-play-v1`).
- Tests: `tests/unit/players/plan-play-explore.test.ts` (new, VC-2001), `registry.test.ts` (new `spec 20 registry` block); the pinned lists in `plan-play.test.ts` and `to-bid-composition.test.ts` now have four names.

Generator, all under `scripts/datagen/`:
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
- Play policy name `plan-play-v1-explore`, factory `createPlanPlayExplorePolicy()`, constant `EXPLORE_PLAY_PERCENT = 10` (all in `src/players/policies/plan-play-explore.ts`). Behavior: no legal move throws; one legal move returns it, no rng read; L >= 2: one `rng.int(0,99)`; if < 10 one `rng.int(0, L-1)` and that move; else `planPlayPolicy.choose(view, moves, rng, knowledge)` (its rng reads follow the single draw).
- `PLAY_POLICY_NAMES` (so far) = `['to-bid-v1','plan-play-v1','plan-play-v2','plan-play-v1-explore']`; `getStrategy('tree-bid-v3+plan-play-v1-explore')` resolves; `STRATEGY_NAMES` unchanged.
- rng-copy rule for comparisons with `plan-play-v1` (D-005): the copy of the rng state is taken AFTER the explore draw, for both the non-explore equality check and the 5-10% statistic.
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
- datasets complete? see `evaluation/data-recipe.md` (complete only when all four `validate` calls pass).
- Everything not listed as done in section 1.
- `play-train` was run for real only on `play1-3p` (not all four runs); Iteration 11 trains on all.
- `plan-play-v1-explore` is not in the `eval-plays` presets and not seated (BR-2005); a test pinning that `createGame` never seats it comes in a later iteration (VC-2022).
- A 3-player, 2-game random-strategy plays run yields 1938 decision rows (969 per game); the made-bid rate there (17.6%) is not meaningful for FR-2003 (random strategies).

## 7. Data generation runs (Iteration 3)
- Frozen source copy: `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src/` (Iteration 2 commit ce250f5; never edit; run generation only from here).
- Datasets dir: `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/` with runs `play1-3p`, `play1-4p`, `play1-5p`, `play1-6p` (10,000 games, shard size 1000, `--record plays`, `--workers 2` each, strategy `tree-bid-v3+plan-play-v1-explore` on every seat) and `play1-smoke` (20 games). Logs `datasets/play1-<n>p.log`.
- Check: `cd <frozen src> && pnpm generate-data validate --run-id play1-3p --out <datasets dir>` (same for 4p, 5p, 6p); complete only when all four pass (status OK, `record: plays`, made-bid 30-70 %). Resume: same command and run id (see `evaluation/data-recipe.md` for exact commands and PIDs).
- Smoke: validate OK, `record: plays`, made-bid 48.6 %.

## 8. Play features, TypeScript (Iteration 4)
File `src/players/features/play-features.ts`; tests `tests/unit/players/play-features.test.ts` (20 tests). Exports: `PLAY_FEATURES_VERSION = 1`, `PLAY_STATE_FEATURE_NAMES`, `PLAY_HAND_FEATURE_NAMES`, `PLAY_CANDIDATE_FEATURE_NAMES`, `PLAY_FEATURE_NAMES` (their concatenation), `PlayInput`, `playStateFeatures(input)`, `playCandidateFeatures(input, card)`, `playFeatures(input, card)`, `playInputFromView(view, knowledge)`.
- Vector = 29 float64 numbers, no rounding, booleans 0/1. `playFeatures` = `playStateFeatures` (13) ++ `playCandidateFeatures` (16 = Hand 4 + Candidate 12).
- Ordered names, boundaries (index: name):
  - State (0-12): n_players, cards_dealt, trick_number, tricks_left, position_in_trick, is_leader, seats_after, bid, tricks_won, need, others_need_sum, others_over_count, no_trump.
  - Hand (13-16): cards_in_hand, trumps_in_hand, led_suit_in_hand, masters_in_hand.
  - Candidate (17-28): rank_value, is_trump, is_led_suit, is_off_suit, beats_winner, is_master, unseen_higher_in_suit, unseen_trumps, is_lowest_legal, is_highest_legal, n_legal, known_voids_after.
  - The state-only baseline of FR-2021 is exactly the first 13 names (the `single` baseline keeps `no_trump`, which is inside them). Python slices by name.
- `PlayInput` (snake_case = dataset columns): n_players, cards_dealt, dealer, seat, trump_suit (letter | null), your_hand (card ids), bids_so_far (number[], all non-null), tricks_won_so_far, current_trick ({seat, card id}[] in play order), cards_played_this_hand (ids in play order, completed tricks then the current trick; equals the recorded column), trick_number, legal_cards (ids). No field carries another seat's hand or the stock.
- `trick_number` is 0-based = completed tricks (the recorded column). Required: `len(cards_played_this_hand) == trick_number*n_players + len(current_trick)`, else throws. `legal_cards` = the legal play ids (recorded `legal_move_ids` with the `play:` prefix, if any, removed by the caller); the candidate must be in it.
- Derived definitions: see D-008..D-011. strength = tier*100 + (rankValue-2); led suit = suit of the first card of `current_trick`, else the candidate's suit (leading); unseen = 52 cards (every player count) minus hand minus played (includes face-up trump card and stock); master = no unseen card of greater strength; voids reconstructed from the played cards (first leader `dealer+1`, winner leads next); `tricks_left = cards_dealt - trick_number`; `known_voids_after` counts seats still to play after this one that are void in the led suit.
- `is_lowest_legal` / `is_highest_legal`: candidate strength equals the min / max over `legal_cards` (strength with no led suit when leading); both 1 when one card or equal strengths.
- `playInputFromView(view, knowledge)`: legal cards from `knowledge.legalPlays(view.yourHand, view.currentTrick)`; throws if `playedTricks` null, `view.you` null or a seat has not bid. Does not call the tracker (voids and unseen come from the input itself; test checks agreement with `track` for voids and count).
- french-52 only: other decks throw `UnsupportedDeckError` (via `rankValue`).

## 9. Play features, Python (Iteration 5)
File `ml/bid-model/src/bid_model/play_features.py`; tests `ml/bid-model/tests/test_play_features.py` (10 tests; the TS parity test skips when the scratch file is absent). Exports: `PLAY_FEATURES_VERSION = 1`, `PLAY_FEATURE_NAMES` (29, identical to the TS list and order), `PlayInput` (frozen dataclass, `from_mapping`), `play_features(row_or_input, card) -> list[float]`, `state_slice()` (= `slice(0, 13)`, the State group and the FR-2021 state-only baseline). Definitions mirror D-008..D-011 exactly (voids rebuilt from `cards_played_this_hand`, face-up trump unseen, tie rules).
- Row-to-input mapping (`PlayInput.from_mapping(row)`, accepts a recorded `decisions` row or a parity `input`): `n_players = len(bids_so_far)` (unless given); `trump_suit = trump_card[-1:]` or `None` when `trump_card` is null (unless `trump_suit` given); `legal_cards = legal_move_ids` with the `play:` prefix removed (unless `legal_cards` given); `current_trick` `{seat, card}` -> `(seat, card)`; `your_hand`, `bids_so_far`, `tricks_won_so_far`, `cards_played_this_hand`, `cards_dealt`, `dealer`, `seat`, `trick_number` copied. Raises `ValueError` if `len(cards_played_this_hand) != trick_number*n + len(current_trick)`, or if the candidate is not in `legal_cards`.
- Scratch parity file: `scripts/make-play-feature-seed.ts` writes `.data/play-feature-seed.json` (git-ignored, never committed): `{features_version, names, entries:[{input, row, cards:[{card, features}]}]}`, `row` = dataset-style columns incl. `trump_card` and `legal_move_ids` with `play:` prefix. Games: seeded `argentina-fidepo`, `random+to-bid-v1`, 3..6 players; every STRIDE-th decision with >= 2 legal moves is kept.
- Regenerate and test (repo root, then project): `pnpm tsx scripts/make-play-feature-seed.ts` (options `--games-per-count 75 --stride 10 --out <path>`; ~25 s, 14,274 decisions, 62,279 vectors, ~17 MB), then `cd ml/bid-model && uv run pytest tests/test_play_features.py`. The committed cross-check is the fixture of Iteration 8/12.
- Python checks: new files pass ruff/format/ty; full-package ruff/ty is WAIVED (D-013): `q_model.py`/`cli.py` have 27 ruff errors, 1 format issue, 1 ty error at HEAD. `uv run pytest` is green (95 tests).

## 10. play-extract (Iteration 6)
Files: `ml/bid-model/src/bid_model/play_extract.py` (`extract_plays`, `split_of`, `trump_row_kept`, `OUTPUT_COLUMNS`, `PlayExtractSummary`), `io.py` (new `PLAY_DECISION_COLUMNS`, `read_play_rows`), `cli.py` (subcommand `play-extract`), tests `ml/bid-model/tests/test_play_extract.py` (12 tests; two build a real 3-player 6-game `--record plays` run with `pnpm generate-data`, ~4 s). Full pytest: 107 passed.
- Command (from `ml/bid-model`): `uv run bid-model play-extract --run-id <id>... [--datasets <dir>] --out <dir> [--workers N]`. `--datasets` default is `<repo>/.data/datasets` (same as `extract`); for the real runs pass `--datasets /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets` with `--run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p`. `--workers N` processes N shards in parallel (output identical for any N); default 1. Stdout: `play-extract: kept K of S play rows (forced single-move dropped F); trump a of b candidates, no_trump c` and `play-extract: splits train=.. validation=.. test=..`. Exit 1 with `bid-model: <problem>` on a bad run; nothing is written then.
- Output layout: directory `--out` holds one Parquet file per (run, shard): `<run-id>-<shard:05d>.parquet` (e.g. `play1-3p-00000.parquet`); stale `*.parquet` in `--out` are deleted first. No other file. Same inputs give byte-identical files.
- Columns, in order (36): `game_id` String, `hand_index` Int64, `step` Int64, `seat` Int64, `regime` String (`trump` | `no_trump`), `split` String (`train` | `validation` | `test`), then the 29 `PLAY_FEATURE_NAMES` in their order (State 0-12, Hand 13-16, Candidate 17-28) each Float64 (integer-valued), then `y` Int64 (= `hand_points`). Features are those of the CHOSEN card (`chosen_move_id` without `play:`).
- Rules: rows with `len(legal_move_ids) == 1` dropped; `regime = no_trump` iff `trump_card` is null; every other no-trump row kept; trump row kept iff `fnv1a32("<game_id>|<hand_index>|<step>") % 4 == 0` (decided before features are computed); `split` from `fnv1a32(game_id) % 100` (< 80 train, < 90 validation, else test), `fnv1a32` from `bid_model.features`.
- Input contract: manifest `params.record` must be `plays`; any other value or a missing value is rejected (D-015). Manifest versions 2/4, shard sha256 checked (as `extract`).
- Counts on `play1-smoke` (20 games, 3 players, read-only dataset): 19,380 play rows, 4,604 forced dropped, trump 3,051 of 12,201 candidates kept, no_trump 2,575 kept (5,626 total); splits train 4,498 / validation 849 / test 279 (20 games only).
- Counts per shard 0 of each real run (1,000 games): 3p 969,000 rows -> trump 152,298 + no_trump 129,417; 4p 780,000 -> 104,548 + 122,714; 5p 600,000 -> 67,024 + 108,812; 6p 480,000 -> 44,458 + 96,015. Whole-run projection (x10): no_trump ~4.6M, trump ~2.4M rows in about 117 MB of Parquet (shard files 1.8-4.0 MB).
- Throughput (one process, Apple silicon, one real shard each): 3p 23.6 s (41k decisions/s, 11.9k kept rows/s), 4p 17.9 s, 5p 12.9 s, 6p 9.6 s (50k decisions/s, 14.6k kept rows/s). Projected all four runs (40 shards): about 640 s (~11 min) with `--workers 1`, measured on the whole `play1-3p` run with `--workers 8`: 71.6 s wall (2,816,081 kept of 9,690,000 rows: trump 1,521,389 of 6,087,487 candidates, no_trump 1,294,692; splits 2,251,856 / 283,243 / 280,982 = 79.96 / 10.06 / 9.98 %; 38 MB Parquet), so all four runs take about 3.5 min with 8 workers.
- Python checks: new/touched files pass ruff check, ruff format --check, ty check. Full package at HEAD and now: ruff 22 errors, format 1 file, ty 1 diagnostic (all pre-existing in `q_model.py`/`cli.py`; `cli.py` alone: 1 ruff error (E501 line 149, q-train, `# fmt: skip`), 0 format, 0 ty, same before and after). D-013's earlier "27" was a different count of the same findings.

## 11. play-train (Iteration 7)
Files: `ml/bid-model/src/bid_model/play_model.py` (`train_play`, `select_cell`, `estimate_json_bytes`, `CellFit`, `MODEL_NAMES`, `REPORT_FILE`, `GRID`, `SMOKE_CELL`, `MAX_JSON_BYTES`, `METADATA_RESERVE_BYTES`), `cli.py` (subcommand `play-train`), tests `ml/bid-model/tests/test_play_train.py` (10 tests, ~18 s). Full pytest: 117 passed. Decisions D-018..D-020.
- Command (from `ml/bid-model`): `uv run bid-model play-train --features <play-extract dir> --out <model dir> --run-id <id>... [--smoke]`. `--run-id` required unless `--smoke`. Exit 1 `bid-model: <problem>` for an empty features dir, a model with an empty split, or no cell fitting 1,500,000 bytes (no report then).
- Recipe: `HistGradientBoostingRegressor(loss="squared_error", learning_rate=0.08, min_samples_leaf=200, early_stopping=False, random_state=1)`, grid `max_iter` {200,400} x `max_leaf_nodes` {15,31}; smoke = one cell (20, 15), no size limit. Winner = lowest validation MSE among cells with estimated JSON <= 1,500,000 bytes, ties to the smaller file, then the earlier cell (order: (200,15), (200,31), (400,15), (400,31)). Baseline = same cell, `x[:, :13]` (State group), trained and scored on the same splits; `single` baseline keeps `no_trump` (it is among the 13).
- Model directory (`--out`): `trump.joblib`, `notrump.joblib`, `single.joblib` (one fitted estimator each, `joblib.load`), `report.json`. Stale `*.joblib` and `report.json` are removed first. Same inputs, same machine, `OMP_NUM_THREADS=1` give byte-identical files (no timings in the report).
- Estimator input: 29 columns in exactly `PLAY_FEATURE_NAMES` order for ALL three models (State 0-12 incl. `no_trump` at index 12, Hand 13-16, Candidate 17-28); `trump` and `notrump` keep the constant `no_trump` column. Features are float32 (integer-valued, exact); `predict` expects an array of that width. `n_features_in_ == 29`.
- `report.json` keys: `report_version` (1), `smoke`, `run_ids`, `random_state` (1), `sklearn`, `numpy`, `features_version` (1), `feature_names` (29), `state_feature_count` (13), `grid` {`max_iter`, `max_leaf_nodes`, `learning_rate`, `min_samples_leaf`}, `max_json_bytes` (null in smoke), `metadata_reserve_bytes` (4096), `models.{trump,notrump,single}` = {`file`, `rows` {train, validation, test}, `cells` [{`max_iter`, `max_leaf_nodes`, `validation_mse`, `json_bytes_estimate`, `fits`}], `chosen` {`max_iter`, `max_leaf_nodes`}, `validation_mse`, `json_bytes_estimate`, `test_mse`, `baseline_test_mse`, `beats_baseline`}. Export: refuse a model with `beats_baseline == false` unless `--smoke` (FR-2022).
- Size estimate (D-019): compact `dump_model` text of `{model_version:1, kind:"gbm-play", model, features_version:1, feature_names, base_score, trees}` + 4096. Tree arrays come from `q4_model._head_dict` (float32-floored thresholds). Iteration 8 must keep the tree arrays identical and assert `final_size <= json_bytes_estimate`.
- Stdout (one line each): `play-train: <name> rows train=.. validation=.. test=..`, per cell `play-train: <name> cell max_iter=.. max_leaf_nodes=.. validation_mse=.. json_bytes=..`, `play-train: <name> chosen max_iter=.. max_leaf_nodes=.. test_mse=.. state_only_baseline_test_mse=..`, plus a `warning:` line when the test MSE is not below the baseline.
- Observed on real `play1-3p` (extract `--workers 8`: 2,816,081 rows: trump 1,521,389, no_trump 1,294,692; train/val/test single 2,251,856 / 283,243 / 280,982), 10 cores, default threads, 64 GB machine: 217 s wall (1,462 s user), peak RSS 2.62 GB (`/usr/bin/time -l`). All four cells fit (largest 400x31 about 836 KB of 1.5 MB). Winner for every model: max_iter 400, max_leaf_nodes 31. Test MSE vs state-only baseline: trump 19.211 vs 20.705; notrump 18.847 vs 20.095; single 19.129 vs 20.457 (all below). Projection for all four runs (about 7M rows: 2.4M trump, 4.6M no_trump; single = both): about 2.5x rows, so roughly 10 min and under 7 GB; the 400x31 cell at that scale may approach but is unlikely to exceed 1.5 MB (size grows with leaves, about 0.84 MB at 1.2M rows).
- Python checks: `play_model.py` and `test_play_train.py` pass ruff check, format --check, ty check. `cli.py`: ruff 1 error (pre-existing E501), 0 format, 0 ty, same as HEAD. Full package unchanged from Iteration 6 (22 ruff errors, 1 format file, 1 ty diagnostic).
