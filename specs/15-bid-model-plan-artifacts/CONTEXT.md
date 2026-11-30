# CONTEXT: spec 15 bid model (rewritten each iteration)

## Current state

COMPLETE (after Iteration 11 of 11). The feature is shipped and documented. `tree-bid-v1` is registered with the committed model `src/players/models/bid-tree-v1.json` and `game-service` seats it in new `argentina-fidepo` games (`random` for the other presets; stored games with `random` still load and play). `STRATEGY_NAMES` is `['random', 'baseline-v1', 'baseline-v1-tobid', 'tree-bid-v1']`. `pnpm simulate` is unchanged (random only). Everything described below exists: the heuristic strategies, the generator `--record bids` mode (schema 2 / generator 3), the 29 bid features, `ml/bid-model/` (`extract`, `train`, `export`), the model loader, `createTreeBidStrategy`, `pnpm eval-bids`, the gated e2e smoke test. The dataset (1,000,000 games) and the candidate model were built in Iterations 8-9 and evaluated in Iteration 10 (results in iterations/10-register-tree-bid.md).

Human documentation (Iteration 11): `docs/bid-model.md` (new), `docs/development.md` (new section 22; edits to sections 2, 12, 15, 19 incl. new 19.12, 21), `docs/architecture.md`, `docs/implementation.md`, `docs/design.md` (new 8.3b), `docs/__future__/data-generation.md`, `README.md`. The docs stand alone (no reference to the plan, spec or this directory). Nothing remains to implement; a new model version is a new `bid-tree-vN` (docs/bid-model.md section 4.4).

Branch: `fedecasta-ai/ai-bid` (do not switch; never push).

## File map

| Path | Role |
|---|---|
| `src/players/strategies/baseline.ts` | `baseline-v1`, `baseline-v1-tobid`, `playMode`, `fnv1a32`, `winProbability`, `estimateTricks`, `BASELINE_V1`, `UnsupportedDeckError`, `chooseToBidPlay` |
| `src/players/registry.ts` | registers `random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1` (`createTreeBidStrategy(parseBidTreeModel(<bid-tree-v1.json import>))`) |
| `tests/unit/players/baseline.test.ts` | VC-1500..1506, 1553, 1558 (baseline half), golden pins |
| `tests/unit/players/registry.test.ts` | `STRATEGY_NAMES` assertion (four names) |
| `src/players/models/bid-tree-v1.json` | the committed model (286,904 bytes, sha256 3070e080ca0af7131daea56ac38726c64b8f109b6236fc7d2c619311e3909834); in `.prettierignore` |
| `tests/fixtures/bid-tree-predictions.json` | the real 200-row prediction fixture (sha256 9321b275...3588); in `.prettierignore`; second pair in `MODEL_FIXTURE_PAIRS` |
| `tests/unit/players/tree-bid-v1.test.ts` | VC-1507, VC-1556 (1,000 games x 3..6 players, real model, about 3 min), NFR-1503 size, VC-1557 benchmark gated by `BID_MODEL_BENCH=1` |
| `tests/unit/service/seat-strategy.test.ts` | VC-1555 (per-preset seat strategy; stored `random` game plays to the end) |
| `tests/unit/governance/bid-model-governance.test.ts` | VC-1566 (greps, `git check-ignore`, tracked files, `trained_on`, `pyproject.toml`) |
| `scripts/datagen/args.ts` | `--record all\|bids` (`RunOptions.record`, error `--record must be all or bids`) |
| `scripts/datagen/constants.ts` | `SCHEMA_VERSION = 2`, `GENERATOR_VERSION = 3`, `RECORD_MODES`, `RecordMode`, `DEFAULT_RECORD` |
| `scripts/datagen/schema.ts` | `play_mode` in `PendingDecisionRowSchema`; new `BidDecisionRowSchema`; `ManifestParamsSchema.record` |
| `scripts/datagen/recorder.ts` | `createRecorder(state, record = 'all')`; sets `play_mode`; in `bids` keeps bid rows only, no `hidden_*` |
| `scripts/datagen/game.ts` | `playRecordedGame({record})`: check 3 counts bid moves in `bids`; `replayAgainst({record})` compares only bids |
| `scripts/datagen/labels.ts` | `buildTables({record})` skips the play-row count check in `bids` |
| `scripts/datagen/manifest.ts` | `staleVersionMessage(runDir, runId)`: FR-1514 line from the two version fields only (before the manifest is parsed) |
| `scripts/datagen/run.ts` | resume guard compares `record` (`has a different record`); stale-version refusal first |
| `scripts/datagen/validate.ts` | stale-version refusal; `BidDecisionRowSchema` and `n_players x n_hands` rows per game in `bids` |
| `scripts/datagen/report.ts` | `formatReport(runId, status, stats, record = 'all')` prints `record: <mode>` as line 2 |
| `tests/unit/datagen/record-bids.test.ts` | VC-1510..1516, FR-1515 (CLI-level) |
| `src/players/features/bid-features.ts` | `FEATURES_VERSION`, `FEATURE_NAMES`, `BidInput`, `bidFeatures` (spec §7.5) |
| `scripts/make-bid-fixtures.ts` | writes `tests/fixtures/bid-features.json` (10 games x 5 players `baseline-v1`, 200 rows by fixed stride) |
| `tests/fixtures/bid-features.json` | `{ features_version, feature_names, rows: [{ input: BidInput, features: number[29] }] }`; in `.prettierignore` |
| `tests/unit/players/bid-features.test.ts` | VC-1533 TS half: fixture, coverage, hand-computed cases |
| `eslint.config.mjs`, `.prettierignore` | both ignore `ml/` |
| `ml/bid-model/pyproject.toml` | uv project: Python `>=3.14,<3.15`, numpy, polars, pyarrow, `scikit-learn~=1.7.0`; dev pytest, ruff, ty; script `bid-model = bid_model.cli:main`; hatchling build; ruff E,W,F,I,UP,B,SIM line 88; pytest `pythonpath=["src"]` |
| `ml/bid-model/uv.lock`, `.python-version` | committed; `.venv/` is git-ignored |
| `ml/bid-model/src/bid_model/features.py` | `FEATURES_VERSION`, `FEATURE_NAMES`, `INT_FEATURES`, `BidInput` (frozen dataclass, `from_mapping`), `bid_features`, `fnv1a32`, `round_half_up` |
| `ml/bid-model/src/bid_model/io.py` | `BidModelError`, `load_run`, `verify_run`, `iter_bid_shards`, `read_bid_rows`, `DECISION_COLUMNS` (the column allow-list) |
| `ml/bid-model/src/bid_model/extract.py` | `extract(run_ids, datasets, out, max_rows, seed) -> ExtractSummary`, `OUTPUT_COLUMNS`, `KEY_COLUMNS` |
| `ml/bid-model/src/bid_model/train.py` | `train(...) -> TrainResult`, `calibrate`, `split_buckets`, `DEFAULT_GRID`, `SMOKE_GRID`, `MAX_JSON_BYTES`, `MSE_RATIO_LIMIT` |
| `ml/bid-model/src/bid_model/export.py` | `export_model`, `dump_model`, `tree_arrays`, `validate_model` (§7.6), `walk_tree` (pure-Python float32 walker), `MODEL_FILE`, `TRAIN_FAILED_FILE`, `DEFAULT_FIXTURE` |
| `ml/bid-model/src/bid_model/cli.py` | `main(argv) -> int`, `build_parser`; subcommands `extract`, `train`, `export` |
| `tests/fixtures/smoke/bid-tree-smoke.json`, `bid-tree-predictions.json` | committed smoke model + 200-row prediction fixture (in `.prettierignore`); recipe in `iterations/05-train-export.md` |
| `ml/bid-model/tests/` | `helpers.py` (`write_run` synthetic run, `bid_row`, `REPO_ROOT`), `conftest.py` (`tiny_run` real generator run), `test_features.py`, `test_extract.py`, `test_train.py`, `test_export.py`; `helpers.write_features(out, n_games, rows_per_game, noise)` writes a synthetic `natural/` set (`y = n_trumps`, or noise) |
| `src/players/models/bid-tree-model.ts` | `BidTreeModelSchema` (zod, §7.6), `BidTreeModel`, `BidTree`, `parseBidTreeModel`, `walkTree` |
| `src/players/strategies/tree-bid.ts` | `createTreeBidStrategy(model): AIStrategy` named `tree-bid-v1` |
| `tests/unit/players/bid-tree-model.test.ts` | VC-1550 (exports `MODEL_FIXTURE_PAIRS`, the (model, fixture) list), VC-1554 |
| `tests/unit/players/tree-bid.test.ts` | VC-1551/1552/1553 (tree), VC-1558 tree half, FR-1554, 20-game smoke per player count |
| `scripts/eval-bids.ts` | `pnpm eval-bids`: `runCli(args, io)`, `playTable`, `pairedDifference`, `evalBlock`, `DEFAULT_MODEL_PATH`; builds seats with `createAiPlayer` and the injected tree strategy |
| `tests/unit/scripts/eval-bids.test.ts` | VC-1560/1562/1564, FR-1563 (in process, smoke model, 20 games) |
| `tests/unit/pipeline/bid-model-smoke.test.ts` | VC-1563 e2e; skipped unless `BID_MODEL_E2E=1`; spawns `pnpm generate-data` and `uv run bid-model ...` (about 10 s) |
| `docs/bid-model.md` | human guide: what the AI does, pipeline tasks, results, ship a new version, limits, troubleshooting |
| `specs/15-bid-model-plan-artifacts/` | this directory |

## Public interfaces

All exported from `src/players/strategies/baseline.ts`:

```ts
export const BASELINE_V1: Readonly<{ trumpBase: 0.1; trumpSpan: 0.9; offAce: 0.75; offKing: 0.4;
  offQueen: 0.2; jitterNoneBelow: 70; jitterMinusBelow: 85 }>;
export class UnsupportedDeckError extends Error {}           // name 'UnsupportedDeckError'
export function roundHalfUp(x: number): number;              // floor(x + 0.5)
export function rankValue(card: Card): number;               // 2..14; throws UnsupportedDeckError
export function winProbability(card: Card, trumpSuit: string | null): number;
export function estimateTricks(hand: readonly Card[], trumpSuit: string | null): number; // est of §7.1
export function fnv1a32(text: string): number;               // unsigned, UTF-8 bytes
export function playMode(gameId: string, handIndex: number, seat: number): 'natural' | 'to-bid';
export function chooseToBidPlay(view: PlayerView, moves: LegalMove[]): LegalMove; // for tree-bid-v1
export const baselineStrategy: AIStrategy;                   // name 'baseline-v1'
export const baselineToBidStrategy: AIStrategy;              // name 'baseline-v1-tobid'
```

How the strategies read the view: `view.yourHand` (also `cardsDealt` = its length at bid time), `view.trumpCard` (null = no trump), `view.gameId`, `view.handIndex`, `view.you`, `view.seats[view.you].bid/tricksWon`, `view.currentTrick` (led suit = `currentTrick[0].card.suit`). A decision is a bid iff `moves[0].move.type === 'bid'`. Both strategies call `rankValue` on every card of `yourHand` first (any non-french-52 card throws).

Tree strategy:

```ts
// src/players/models/bid-tree-model.ts
export const BidTreeModelSchema; export type BidTreeModel; export type BidTree;
export function parseBidTreeModel(json: unknown): BidTreeModel;  // throws Error('bid-tree-model: ...')
export function walkTree(tree: BidTree, x: readonly number[]): number; // Math.fround(x[f]) <= threshold
// src/players/strategies/tree-bid.ts
export function createTreeBidStrategy(model: BidTreeModel): AIStrategy; // name 'tree-bid-v1'
```

Inject a model by parsing it (`parseBidTreeModel(JSON.parse(text))`) and calling the factory; the registered `tree-bid-v1` uses the committed model. Bid: features -> `walkTree` -> `clamp(pred + (calibration[String(D)] ?? 0), 0, D)` -> nearest legal bid, ties to the HIGHER tricks; no rng call. Play: `chooseToBidPlay`. Every decision first runs `rankValue` over `yourHand` (UnsupportedDeckError). `parseBidTreeModel` also checks `features_version === FEATURES_VERSION`, `feature_names === FEATURE_NAMES`, equal tree array lengths, child indices > parent and in range. The model module uses `zod` (allowed for `players` by the layer matrix); it does no file I/O, callers read the JSON (tests use `node:fs`).

Features (`src/players/features/bid-features.ts`):

```ts
export const FEATURES_VERSION = 1;
export const FEATURE_NAMES: readonly string[];   // 29 names, spec 7.5 order
export interface BidInput { n_players: number; cards_dealt: number; dealer: number; seat: number;
  trump_card: string | null; your_hand: readonly string[]; bids_so_far: readonly (number | null)[] }
export function bidFeatures(input: BidInput): number[];  // 29 numbers in FEATURE_NAMES order
```

`pos = (seat - dealer - 1) mod n`; no trump => every suit off-suit; `forbidden_bid` = `tricks_unclaimed` for the dealer (`pos == n-1`) when in `0..D`, else -1 (no exempt-card-count logic); suits are the fixed french-52 `S,H,D,C`; non-french cards throw `UnsupportedDeckError` (via `rankValue`).

Generator (`scripts/datagen`), spec 15 delta:

```
pnpm generate-data run ... [--record all|bids]        # default all; manifest.params.record
```

Decision rows: `play_mode` (`natural`|`to-bid`|null) after `strategy`; `baseline-v1` -> `playMode(game_id, hand_index, seat)`, `baseline-v1-tobid` -> `to-bid`, others null. `bids` rows: `decision_type` always `bid`, no `hidden_*`; `step` is still the index among all decisions of the game (gaps in bids mode). Versions: a manifest with a lower schema or generator version is refused by `run` and `validate` (`generate-data: run "<id>" was written by schema <s>/generator <g>; this build needs 2/3`, exit 1, no change). `validate` prints `record: <mode>` on line 2.

Python (`ml/bid-model`):

```
uv run bid-model extract --run-id <id> [--run-id <id> ...] [--datasets <dir>] --out <dir> [--max-rows N] [--seed S]
```

`--datasets` defaults to `<repo>/.data/datasets` (resolved from the module path, cwd independent), run dir is `<datasets>/<run_id>`. Output: `<out>/natural/part-NNNNN.parquet` (up to 1,000,000 rows each) and `<out>/bidplay/<run_id>-<shard5>.parquet`. Columns (36): `game_id` str, `hand_index` i64, `seat` i64, `play_mode` str, the 29 features (floats only for `fair_share`, `unclaimed_per_bidder`, `mean_bid_before`, `est_baseline`; every other feature i64), `y` i64. Failures: one `bid-model: <problem>` line on stderr, exit 1 (argparse errors too).

```
uv run bid-model train --features <dir> --out <dir> [--seed 1] [--run-id <id> ...] [--smoke]
uv run bid-model export --model <dir> --out <path> [--fixture <path>] [--smoke]
```

`train` reads `<features>/natural/*.parquet` only; `--run-id` (repeatable, recorded in `trained_on.runs`) is required unless `--smoke`. It writes to `--out`: `model.json` (the full §7.6 file, byte-identical to what `export` writes), `metrics.json`, `test-sample.parquet` (up to 10,000 seeded test rows: `game_id, hand_index, seat`, 29 features, `y`, `prediction` = scikit-learn `predict`), and on an FR-1544 miss `train-failed.txt` (no `model.json`; exit 1). `export` reads those, writes the model file and the fixture `{features_version, rows:[{features:number[29], prediction}]}` (first 200 sample rows), reloads the file and checks the pure-Python walk against `prediction` within 1e-9 (mismatch: both outputs deleted, exit 1). Non-smoke `export` needs 10,000 sample rows and no marker. Model file: compact one-line JSON, key order as §7.6.

## Conventions & invariants

- Bid: exactly one `rng.int(0, 99)` per bid; card play draws no RNG.
- Strength in a trick: trump (200+) > led suit (100+) > other (0+), plus rank value; leading has no led suit, so non-trump cards compare by rank value across suits. Ties go to the first move in `legalMoves`.
- `baseline-v1` behavior is frozen (BR-1501): a change is `baseline-v2`.
- Core purity: `src/players` imports only `src/domain` (`TextEncoder`, `Math.imul` are globals).
- Python reads decisions with an explicit polars schema (the allow-list); `hidden_*` is never read. Manifest versions must be exactly 2/3; every decisions shard SHA-256 is verified for all runs before any output is written; each rerun deletes `*.parquet` in `natural/` and `bidplay/` first.
- `extract` sampling: per shard keys from `np.random.default_rng([seed, run_index, shard])`; natural rows kept as the `max_rows` smallest keys, written in original order. `n_players = len(bids_so_far)`; null `play_mode` rows are dropped and counted.
- - Train: split `fnv1a32(game_id) % 100` (<80 train, <90 validation, else test); grid (leaves x min-leaf) by lowest validation MSE among cells whose full JSON is <= 600,000 bytes; tree metrics MSE/MAE use the raw prediction, hit rate the calibrated rounded one; (b) est_baseline is `clamp(roundHalfUp(est))`, (c) is the raw train mean per (n_players, cards_dealt) (global mean if unseen); calibration keys are every `cards_dealt` present in the data. Walker compares `float(np.float32(x)) <= threshold`.
- `fnv1a32`: offset 2166136261, prime 16777619, `Math.imul` then `>>> 0`.

## Commands

`pnpm eval-bids [--players 3..6] [--games g=5000] [--seed-prefix p=eval-bids] [--model <path>]`: per player count plays seeds `<prefix>-<i>` three times (all `random`, `baseline-v1-tobid`, `tree-bid-v1`) and prints the spec 7.8 block (blocks separated by a blank line; stdout only after all games). Errors: `eval-bids: --players must be 3..6`, `eval-bids: model not found: <path as given>` (also when the default committed model is absent), exit 1. `BID_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline` runs the e2e smoke (CI has no `uv`, so it is skipped by default; D-017).

`pnpm tsx scripts/make-bid-fixtures.ts` (rewrites the fixture; deterministic); `pnpm generate-data run|validate` (see above); `BID_MODEL_BENCH=1 pnpm vitest run tests/unit/players/tree-bid-v1.test.ts` (about 3 min; run on a quiet machine); `pnpm vitest run tests/unit/datagen` (about 40 s); `pnpm typecheck && pnpm lint && pnpm test` (gate; `pnpm format` fixes prettier); `pnpm vitest run tests/unit/players/baseline.test.ts` (about 45 s, 1,000 games); `pnpm test:sim` (Iterations 6, 10, 11; about 55 s).

Dataset run helper form (per count n in 3..6): `pnpm generate-data run --run-id <id> --preset argentina-fidepo --players n --games G --shard-size 1000 --record bids --strategies baseline-v1,... (n names) --replay-every 100` then `pnpm generate-data validate --run-id <id>`; output goes to `.data/datasets/<id>`; the run summary prints `size:` and `duration:`; logs were kept in `.data/logs/`. The run id is part of the game seeds: the same id and parameters reproduce identical shard hashes, a different id does not (so compare resume experiments under one id). `--workers 1` serialises shards (used to kill a run between shards). Full runs: `--games 250000` (about 22-50 min each, 2.2 h for all four at 10 workers). Log lines include a pnpm engine WARN (Node 26 vs wanted 24), harmless.

Python gate (from `ml/bid-model`): `uv sync` then `uv run ruff check && uv run ruff format --check && uv run ty check && uv run pytest` (about 6 s; `tiny_run` calls `pnpm generate-data`, so run from a checkout with `node_modules`). `uv run ruff format .` fixes formatting.

## Known gaps

Dataset (Iteration 8, complete): `.data/datasets/bid-3p`, `bid-4p`, `bid-5p`, `bid-6p` (git-ignored; 250 complete shards each, 250,000 games each, `--record bids`, all seats `baseline-v1`, `argentina-fidepo`, schema 2 / generator 3, built at commit a08aa6e). Decision (bid) rows: 26,250,000 / 27,000,000 / 26,250,000 / 25,500,000 (3p..6p), 105,000,000 rows in all; see record for bytes (3.98 GB total) and made-bid rates (29.8, 42.4, 49.6, 54.4 %; 3p is just under the FR-1522 30 % band, a Should). Pass these run ids to `bid-model extract --run-id bid-3p ...` in Iteration 9. Timings were taken on a shared machine (load average 7-30 from other sessions), so they are upper-ish bounds. Logs are in `.data/logs/`. The default model of `eval-bids` does not exist until Iteration 10.

Candidate model (Iteration 9; now COMMITTED as `src/players/models/bid-tree-v1.json` in Iteration 10; the originals stay git-ignored): features `.data/features/v1` (`natural/` 10,000,000 of 52,496,000 rows, `bidplay/` 52,504,000), model dir `.data/models/v1` with `model.json` = `bid-tree-v1.json` (286,904 bytes, sha256 3070e080ca0af7131daea56ac38726c64b8f109b6236fc7d2c619311e3909834), `bid-tree-predictions.json` (sha256 9321b27527b8ff3e9fc130df8172f0b0d495516843f54a849da26286d4853588), `metrics.json`, `test-sample.parquet`; repeat run `.data/models/v1-repeat` is byte-identical. Chosen grid cell max_leaf_nodes=4096, min_samples_leaf=200 (the largest leaf count of the grid; validation MSE was still falling, so a larger grid is a v2 option). Test MSE tree 1.0249 vs est_baseline 3.2867 vs group_mean 1.8024 (ratio 0.569 of best). Logs in `.data/logs/{extract,train}-v1*.log`.

Evaluation (Iteration 10, `pnpm eval-bids`, 5,000 games per count, 48 min single-threaded; log `.data/logs/eval-bids-10.log`): made-bid tree vs baseline-v1-tobid vs random, 3p 42.5/31.4/14.2 (+11.1 pp, CI [+10.9,+11.2]); 4p 54.7/46.5/16.6 (+8.2 [+8.0,+8.3]); 5p 63.4/54.2/19.5 (+9.1 [+9.0,+9.3]); 6p 70.0/58.3/22.1 (+11.6 [+11.5,+11.8]). FR-1562 met (5p +9.1 >= +2.0). Benchmark (quiet machine): mean bid time 0.00177 ms over 100,000 views; 1,000 5-player games random 36.6 s vs tree-bid-v1 37.3 s, ratio 1.019. `pnpm eval-bids` with no `--model` now evaluates the committed model (default path). Governance test allows `.data/` only in `src/config.ts` (D-019). Benchmark test is gated by `BID_MODEL_BENCH=1` (D-020).
