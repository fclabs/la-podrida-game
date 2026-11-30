# DECISIONS (append-only)

## D-001: Cross-suit strength when leading  (Iteration 1)
**Context**: §7.2 orders trump > led suit > other suits, but when leading there is no led suit, so the strongest/weakest of mixed suits is ambiguous.
**Decision**: Strength = tier (trump 2, led suit 1, other 0) × 100 + rank value; when leading the led tier is empty, so non-trump suits compare by rank value; ties go to the first legal move.
**Rejected**: Per-suit tie rules, or a suit order tiebreak (adds unspecified behavior).
**Consequences**: Leading in win mode plays the highest trump, else the highest rank of any suit; lose mode plays the lowest rank of any suit unless only trumps remain. Frozen by BR-1501.

## D-002: Bid detection and cardsDealt  (Iteration 1)
**Context**: The strategies must tell bid from play and know `cardsDealt` from a `PlayerView`.
**Decision**: Bid iff `moves[0].move.type === 'bid'`; `cardsDealt = view.yourHand.length` (the full hand at bid time); the unsupported-deck check runs on `yourHand` for every decision.
**Rejected**: Using `view.phase` (the moves already carry it); reading `handPlan[handIndex]`.
**Consequences**: Iteration 3's `bidFeatures` should also use hand length as `cards_dealt` for consistency.

## D-003: Game invariants in the 1,000-game test  (Iteration 1)
**Context**: Per-move `checkInvariants` made the 1,000-game test cost about 47 s.
**Decision**: The test runs the card-conservation ledger on every move (`tests/sim/ledger`) and `checkInvariants` on the final state; `applyMove` already rejects illegal moves.
**Rejected**: Per-move invariants (slower, no added coverage of conservation).
**Consequences**: Test takes about 40 s, inside the 120 s timeout.

## D-004: Version refusal reads only the two version fields  (Iteration 2)
**Context**: FR-1514 must refuse an older manifest before changing anything, but an older manifest lacks `params.record` and fails the strict Zod parse.
**Decision**: `staleVersionMessage` (manifest.ts) parses the JSON loosely, reads `schema_version`/`generator_version`, and `run` (in `openRun`, before the param comparison) and `validate` (first) print the FR-1514 line when either is lower than the build. It replaces spec 14's `validate` generator-version message for lower versions; a higher version still reaches the old checks.
**Rejected**: Making `record` optional in the manifest schema (hides stale manifests).
**Consequences**: The two spec-14 tests pinning the old messages were updated to the new line.

## D-005: Bids-mode recorder keeps `PendingDecisionRow` and omits hidden columns at runtime  (Iteration 2)
**Context**: `--record bids` rows have no `hidden_*` columns, but tests and `labels.ts` type rows with them.
**Decision**: The recorder skips play decisions and does not compute `hidden_*` in `bids` mode (one documented cast of the empty hidden part); `step` stays the index among all decisions. `validate` parses with `BidDecisionRowSchema` (strict, no hidden keys), so a wrong row fails check 3. `GameTables.decisions` keeps its type.
**Rejected**: A union row type (breaks every existing test that reads `hidden_hands`).
**Consequences**: Check 3 and the replay in `bids` mode count and compare bid moves only.

## D-006: Feature fixture kept out of prettier  (Iteration 3)
**Context**: `pnpm lint` runs `prettier --check .`; the generated 200-row fixture is not prettier-shaped, and the plan requires byte-identical regeneration.
**Decision**: Added `tests/fixtures/bid-features.json` to `.prettierignore`; the script writes `JSON.stringify(json, null, 1)` plus a newline.
**Rejected**: Running prettier from the script (adds a dependency and a second source of formatting).
**Consequences**: Later generated fixtures under `tests/fixtures/` need the same treatment.

## D-007: Plain readings of spec 7.5  (Iteration 3)
**Context**: A few features leave edge cases open.
**Decision**: `forbidden_bid` follows 7.5 only (dealer and `tricks_unclaimed` in `0..D`; the preset's exempt card counts are ignored). `n_voids` counts over the fixed suits S,H,D,C. `longest_off_suit` is 0 if every off-suit is empty. `n_top_in_suit` counts the trump suit too. `n_kings_alone` excludes the trump suit. `cards_dealt` in the fixture is `handPlan[handIndex]` (equals `yourHand.length` at bid time).
**Rejected**: Using the exempt counts (the spec defines the feature from `tricks_unclaimed` alone).
**Consequences**: `features.py` must use the same readings.

## D-008: Python reads shards with polars and an explicit column schema  (Iteration 4)
**Context**: FR-1531 forbids reading `hidden_*`; `--record all` shards contain them.
**Decision**: `pl.read_ndjson(gunzipped bytes, schema=DECISION_COLUMNS)` with a partial schema returns only the 11 listed columns; rows are filtered to `decision_type == "bid"`. Features are computed per row in pure Python (`features.py`) and stored in a numpy matrix, cast to i64 for count features.
**Rejected**: pandas; reading all columns then dropping hidden ones.
**Consequences**: Feature rows are exactly the TypeScript arithmetic; speed is about 1e5 rows/s per process, within NFR-1502.

## D-009: Verify all shards first, sample with per-shard seeded keys  (Iteration 4)
**Context**: FR-1530 says no output on a bad hash; FR-1532 wants a seeded uniform sample while streaming.
**Decision**: `extract` verifies every decisions shard SHA-256 of every run before creating output directories. Natural rows get a uniform key from `default_rng([seed, run_index, shard])`; the `max_rows` smallest keys are kept (top-N merge after each shard) and written sorted by original order.
**Rejected**: Reservoir sampling (order-dependent RNG draws, harder to make identical across shard layouts).
**Consequences**: Output depends on (seed, run order, shard layout); hash pass reads each shard twice.

## D-010: Package and test layout  (Iteration 4)
**Context**: a fresh `uv sync` must make tests importable.
**Decision**: hatchling build (src layout) plus `pythonpath = ["src"]` for pytest; tests import helpers as `tests.helpers` (`tests/__init__.py`); only decisions shards are hashed (the other tables are not read).
**Rejected**: a flat module layout.
**Consequences**: none for later iterations; add `train.py`/`export.py` beside the others.

## D-011: `train` takes `--run-id`; `model.json` is the exchange file  (Iteration 5)
**Context**: `trained_on.runs` must list the run ids, but `extract` output carries none (game ids are `<run>-<shard>-<n>`), and `export` needs the model without pickling.
**Decision**: `train` gets a repeatable `--run-id` (required unless `--smoke`). It writes the complete §7.6 model as `model.json` plus `test-sample.parquet` with scikit-learn's `prediction` column; `export` validates, writes and self-checks against that column.
**Rejected**: a run-id sidecar written by `extract` (Iteration 4 code); pickling the estimator.
**Consequences**: Iteration 9 must pass `--run-id bid-3p ... bid-6p` to `train`.

## D-012: Float32 comparison and size check  (Iteration 5)
**Context**: scikit-learn casts features to float32, thresholds stay float64; the 600 KB cap is on exported JSON.
**Decision**: The walker uses `float(np.float32(x)) <= threshold` (NumPy 2 would otherwise downcast a Python-float threshold). Each grid cell's size is the byte length of the whole serialized model (compact `json.dumps`, `repr` floats) with worst-case placeholder metrics. Smoke: about 41 bytes per node, 5,210 bytes for 127 nodes; 4,096 leaves is about 8,191 nodes, an estimated 340-500 KB.
**Rejected**: Estimating from node counts.
**Consequences**: TS must use `Math.fround(x) <= threshold`.

## D-013: Metric definitions  (Iteration 5)
**Context**: FR-1542 leaves open what "MSE" of the rounded predictors is.
**Decision**: (a) MSE/MAE on the raw (uncalibrated) tree output, hit rate on the calibrated rounded guess; (b) MSE/MAE of the rounded, clamped `est_baseline`; (c) MSE/MAE of the raw train mean, hit rate of its rounded value. FR-1544 compares (a) against the lower of (b) and (c). `model.metrics.test_*` are (a). `trained_on.rows` counts all natural rows read.
**Rejected**: Comparing calibrated rounded tree output (not a regression error).
**Consequences**: Smoke ratio 0.596.

## D-014: Smoke pair kept out of prettier  (Iteration 5)
**Context**: generated JSON fails `prettier --check`.
**Decision**: `tests/fixtures/smoke/*.json` added to `.prettierignore`.
**Rejected**: reformatting the generated bytes.
**Consequences**: Iteration 10's real fixture and model need the same.

## D-015: Model module validates structure beyond the zod shape  (Iteration 6)
**Context**: FR-1556 requires a named error for a bad model; a malformed tree would otherwise loop or read out of range in `walkTree`.
**Decision**: `parseBidTreeModel` runs the zod schema, then checks `features_version === FEATURES_VERSION`, `feature_names === FEATURE_NAMES`, equal tree array lengths, feature indices in range and child indices greater than the parent and in range (no cycles). All errors start with `bid-tree-model:`.
**Rejected**: Shape-only validation; a step limit in `walkTree`.
**Consequences**: `walkTree` has no guards and runs in a tight loop. Iteration 10's real model must satisfy the same checks (scikit-learn trees do).

## D-016: Parity test pair list and view-based VC-1551  (Iteration 6)
**Context**: VC-1551 compares to "the fixture pred", but the prediction fixture has features only, not views.
**Decision**: The test builds `PlayerView`s from the 200 `BidInput` rows of `tests/fixtures/bid-features.json` and computes pred as `walkTree(model.tree, row.features)` (parity with scikit-learn proven by VC-1550); the expected bid is an independent argmin written in the test. `MODEL_FIXTURE_PAIRS` is exported from `bid-tree-model.test.ts`.
**Rejected**: Matching views to prediction-fixture rows (no shared keys).
**Consequences**: Iteration 10 appends the real pair to `MODEL_FIXTURE_PAIRS`.

## D-017: e2e smoke gated behind `BID_MODEL_E2E=1`  (Iteration 7)
**Context**: `.github/workflows/ci.yml` runs `pnpm test` on ubuntu-latest with only pnpm and Node; there is no `uv`/Python. `vitest.config.ts` includes `tests/unit/**`, so the Python-spawning test would run in CI.
**Decision**: `tests/unit/pipeline/bid-model-smoke.test.ts` uses `describe.skipIf(process.env.BID_MODEL_E2E !== '1')`. When enabled and `uv` is missing it fails with an install hint. 120 s timeout; args passed as arrays via `spawnSync`.
**Rejected**: Running it plainly (breaks CI); installing uv in CI (out of scope, BR-1509 says Python is developer-run).
**Consequences**: The Iteration 10/11 gates must run it explicitly with `BID_MODEL_E2E=1`.

## D-018: eval-bids paired statistic and model path  (Iteration 7)
**Context**: spec 7.8 leaves the interval details and default-model handling open.
**Decision**: Per game made-bid rate = total made / (hands x players); the interval is the mean of per-game differences +- 1.96 x sample sd / sqrt(g) (n-1 divisor; zero width for one game). Without `--model` the path is `<repo>/src/players/models/bid-tree-v1.json` (resolved from the script location); if absent the error is `eval-bids: model not found: <absolute path>`. `--model` is resolved against the cwd and echoed as typed.
**Rejected**: Falling back to a smoke model when the default is absent (silent wrong numbers).
**Consequences**: Until Iteration 10 commits the model, only `--model` works.

(Iteration 9: no decision made; the run followed the plan.)

## D-019: Governance grep treats `.data` as a path and allows `src/config.ts`  (Iteration 10)
**Context**: VC-1566 greps `src/`, `app/`, `scripts/` (outside `scripts/datagen/`) for `.data`; a bare grep also matches property accesses such as `result.data`, and `src/config.ts` names `.data/` as the default `FILE_STORE_DIR` of the spec 06 game store.
**Decision**: The test matches `.data` as a path (preceded by start/space/quote/slash/paren, followed by `/` or a quote) and allows exactly one file, `src/config.ts`. `ml/` and `child_process` + python/uv are matched as in the spec.
**Rejected**: Changing the config default (spec 06 behavior); a plain substring grep (false positives).
**Consequences**: A new path reference to `.data` anywhere else in app code fails the test.

## D-020: Timing benchmark gated by `BID_MODEL_BENCH=1`  (Iteration 10)
**Context**: VC-1557 (mean bid time, 1.3x simulate ratio) is a wall-clock measure, flaky on a loaded CI machine; `pnpm simulate` only accepts random seats (BR-1500).
**Decision**: `tests/unit/players/tree-bid-v1.test.ts` holds both measurements, in process (`runAiLoop` over `createPlayers`, same code as `pnpm simulate`), skipped unless `BID_MODEL_BENCH=1`; the file-size check and the 1,000-game VC-1556 suites always run. The ratio test warms up and plays random and tree once each before timing.
**Rejected**: Changing `simulate`; running timings in the default suite.
**Consequences**: Iteration 11 must rerun with the variable on a quiet machine.

(Iteration 11: no decision made; documentation only. Each entry above was either reflected in the docs or judged internal, see iterations/11-docs.md.)
