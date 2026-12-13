# DECISIONS (spec 20 split-play-model)

## D-001: `plays` mode filters in the recorder and keeps `step` as the global decision index (Iteration 1)
Context: FR-2002 needs play rows without oracle columns; `bids` mode already filters in `createRecorder`.
Decision: `createRecorder` skips rows whose `decision_type` differs from the mode; `step` still counts every decision, so a play row's `step` equals the global decision index of the game (same convention as `bids`, and the FR-2020 sample key `<game_id>|<hand_index>|<step>` stays stable regardless of record mode).
Rejected: renumbering steps within recorded rows (would make `plays` rows differ from `all` rows for the same game).
Consequences: Iteration 6 sample hash is identical for `all` and `plays` data.

## D-002: Shared `recordsMove(record, id)` for the replay and move-count checks (Iteration 1)
Context: the replay (FR-1213) and check 3 had `bids`-only special cases.
Decision: one helper in `game.ts` decides which move ids a mode records (`bids`: `bid:` prefix; `plays`: the rest); `replayAgainst` and check 3 use it, so `validate` check 7 works for `plays` through the same code.
Rejected: duplicating the ternary per mode.
Consequences: a future mode only extends `recordsMove`, `createRecorder`, `validate` expected counts.

## D-003: Validate expects `n_players * plays` decisions in `plays` mode, and rejects hidden_* via a strict schema (Iteration 1)
Context: `validate` row-count and schema checks were keyed on `bids`.
Decision: `PlayDecisionRowSchema` (strict object, `decision_type: 'play'`) parses rows in `plays` runs; expected count is `n_players * (bids + plays)` with bids = 0 for `plays`.
Rejected: skipping the count check for `plays`.
Consequences: hand-edited extra or missing rows are caught as check 5.

## D-004: GENERATOR_VERSION 3 -> 4 with no SCHEMA_VERSION change (Iteration 1)
Context: FR-2002 requires the generator version to increase by 1; table schemas for `all`/`bids` are unchanged.
Decision: only `GENERATOR_VERSION` becomes 4; `SCHEMA_VERSION` stays 2; existing tests pinning 3 and the refusal tests (generator 2 and 3 now refused) were updated.
Rejected: bumping the schema version (no column changed for existing modes).
Consequences: existing datasets of generator 3 cannot be validated or resumed with this build (expected, FR-2002).

## D-005: One rng-copy rule for the explore policy comparisons (Iteration 2)
Context: VC-2001 names two copy points: the non-explore branch compares against `plan-play-v1` on a copy "taken after that draw", while the 5-10% statistic says "copy taken before the explore draw". A copy before the draw would feed `plan-play-v1` the explore draw's value as its first rng read, so the non-explore branch could never match it.
Decision: both the non-explore equality test and the 5-10% statistic use `plan-play-v1` run on an identical copy of the rng state taken AFTER the single `rng.int(0,99)` draw. The spec text is unchanged (R-034).
Rejected: copy before the draw for the statistic (inconsistent with FR-2001's "that policy's own rng reads follow").
Consequences: in the statistic, a difference arises only from exploration (probability about 10% x (L-1)/L, so 6.7% to 9% for L >= 3); tests build the copy by reseeding a counting stream and skipping the drawn values.

## D-006: Existing pinned policy lists updated (Iteration 2)
Context: `plan-play.test.ts` and `to-bid-composition.test.ts` pinned `PLAY_POLICY_NAMES` to three names; registering the explore policy (FR-2000) changes it.
Decision: both pins now list the four names; no other assertion changed. No golden fixture touched.
Rejected: none.
Consequences: Iteration 9 appends `split-play-v1`, `single-play-v1` to these pins too.

## D-007: Four runs in parallel, 2 workers each, detached via perl setsid (Iteration 3)
Context: machine has 10 cores; plan requires at least 2 free; macOS has no `setsid` binary.
Decision: all four runs start at once with `--workers 2` (8 busy cores), each in its own session via `perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV'` under `nohup`, logs in the datasets dir.
Rejected: default workers (all cores per run, 40 workers contending); sequential runs (longer wall time).
Consequences: runs survive the launching session; resuming uses the same command in the frozen copy (see evaluation/data-recipe.md).

## D-008: Feature groups (R-033) (Iteration 4)
Context: spec 7.1 says three candidate-group items are "state-level but belong to the candidate group".
Decision: State group = only the items listed under State in 7.1 (13 names, identical for every candidate, includes `no_trump`). Hand and Candidate hold everything else, including `unseen_trumps`, `n_legal` and `known_voids_after`; the state-only baseline of FR-2021 uses the first 13 names only. `PLAY_FEATURE_NAMES` is State, Hand, Candidate in that order so Python slices by name.
Rejected: putting unseen trumps / number of legal cards / known voids in State (they depend on the legal list or the led suit).
Consequences: Iteration 5 mirrors the names; Iteration 7 trains the baseline on `names[0:13]`.

## D-009: Voids and unseen derived from the PlayInput itself (Iteration 4)
Context: FR-2010's `PlayInput` has no per-seat play history, so the recorded row cannot give the tracker's `voids`.
Decision: the feature code rebuilds who played each card from `cards_played_this_hand` (first leader `dealer+1`, winner of a trick leads the next, spec 15 7.2 strength) and marks a seat void in the led suit when it did not follow; `unseen` = 52 cards minus hand minus played (the face-up trump card stays unseen: it can beat a card while in the dealer's hand; spec's master definition says "outside the seat's hand and the played cards"). `playInputFromView` therefore does not call the tracker; a test checks agreement with `track` on voids.
Rejected: extra `known_voids` field in PlayInput (not in FR-2010, would need Python to rebuild it anyway); the tracker's unseen (excludes the trump card).
Consequences: Python must rebuild voids the same way from the row (Iteration 5). Assumes must-follow-suit, true for every french-52 preset.

## D-010: Lead-case and legal-list conventions (Iteration 4)
Context: spec leaves ties and trick-level details open.
Decision: `tricks_left = cards_dealt - trick_number` (includes the trick in progress); `beats_winner` compares strengths with the led suit (1 when leading); `is_lowest_legal`/`is_highest_legal` use strength with no led suit when leading and with the led suit when following, and are 1 when the candidate ties the min/max (equal-strength off-suit cards of different suits, single legal card); `masters_in_hand` when leading uses each hand card's own suit as led, when following the led suit; `unseen_higher_in_suit` compares rank values within the candidate's suit; `unseen_trumps` is 0 on no-trump hands.
Rejected: tie-breaking lowest/highest by suit order (no basis in the spec).
Consequences: Python replicates these exactly; fixture parity in Iteration 5.

## D-011: `trick_number` 0-based and legal list as card ids (Iteration 4)
Context: Iteration 5/6 read recorded rows.
Decision: `trick_number` is the recorded 0-based column (completed tricks); `legal_cards` are card ids, not move ids; `bids_so_far` is all non-null at play time.
Rejected: 1-based trick number.
Consequences: Iteration 6 strips the move-id prefix from `legal_move_ids`.

## D-012: Python EXPECTED_GENERATOR_VERSION bumped to 4 (Iteration 5)
Context: Iteration 1 raised the generator to 4 but `ml/bid-model/src/bid_model/io.py` still required 3, so `test_extract_real_run_has_one_row_per_bid_row` failed and Iteration 6 extraction would refuse new runs.
Decision: operator decision: `EXPECTED_GENERATOR_VERSION = 4`; pins updated in `tests/helpers.py` (default `generator_version`) and `tests/test_extract.py` (message `needs 2/4`). Nothing else changed.
Rejected: accepting both 3 and 4 (spec 20 FR-2002 retires generator 3).
Consequences: bid datasets of generator 3 can no longer be extracted by Python (same as TS validate).

## D-013: Full-package ruff/ty waived; checks run on new/touched files only (Iteration 5)
Context: at HEAD (before any Iteration 5 change) `uv run ruff check` reports 27 errors, `ruff format --check` 1 file, and `ty check` 1 error, all in `q_model.py` and `cli.py`.
Decision: operator decision: leave those untouched (no reformat); run ruff check, ruff format --check and ty check on the new and touched files; full `uv run pytest` must be green.
Rejected: fixing q_model.py/cli.py here (out of scope, risk to frozen bid pipeline).
Consequences: later Python iterations keep the same per-file rule unless the operator cleans up q_model.py/cli.py.

## D-014: Parity seed keeps every 10th decision, grouped per decision (Iteration 5)
Context: emitting every legal card of every decision of 300 games would write over 500 MB.
Decision: `--stride 10` (default) keeps every 10th decision with >= 2 legal moves; entries are `{input, row, cards:[{card, features}]}`, so input and row are stored once per decision.
Rejected: one entry per card (input duplicated, 36 MB per 20 games).
Consequences: 62,279 vectors for the default 300 games, above the 10,000 floor of VC-2004.

## D-015: play-extract rejects runs not recorded with `--record plays` (Iteration 6)
Context: VC-2002-derived; a `--record all` run has bid rows (step numbering and `hidden_*` columns) and the pipeline contract is `plays`.
Decision: `extract_plays` reads `manifest.params.record` and raises `bid-model: run "<id>" was recorded with --record <mode>; play-extract needs --record plays` (exit 1, nothing written, checked before any shard is read) for `all`, `bids` or a missing value.
Rejected: handling `all` by filtering `decision_type == 'play'` (would silently accept rows with `hidden_*` columns present in the file and a different volume; the allow-list read would still avoid them, but the contract is `plays`).
Consequences: synthetic test runs must carry `params.record` in their manifest (`make_run` in the test file patches it).

## D-016: Output is one Parquet file per (run, shard), Float64 features, string regime and split (Iteration 6)
Context: tens of millions of decisions; Python features cost about 80 us per row.
Decision: stream shard by shard, write `<run-id>-<shard:05d>.parquet` as each shard finishes (as `q-extract`); optional `--workers N` runs shards in parallel with `ProcessPoolExecutor` (file content is independent of N). Columns: keys (`game_id, hand_index, step, seat`), `regime`, `split`, 29 Float64 features, `y` Int64. No sampling randomness: every choice is a hash of the ids, so output is a pure function of the inputs.
Rejected: one big file (memory); Float32 features (no benefit, risk against the 1e-9 parity); a `--seed` (nothing is random).
Consequences: Iteration 7 reads all `*.parquet` of the directory, filters on `regime` and `split`; row order is run order, shard order, game order within the shard.

## D-017: Play rows are read through a separate allow-listed reader (Iteration 6)
Context: `read_bid_rows` filters `decision_type == 'bid'` and its column set lacks the play-state columns.
Decision: `io.py` gets `PLAY_DECISION_COLUMNS` (17 columns, no `hidden_*`) and `read_play_rows(path)`; existing functions untouched.
Rejected: parametrising `read_bid_rows` (touches the frozen bid pipeline).
Consequences: none for existing commands.

## D-018: `--smoke` of `play-train` and `--run-id` (R-031) (Iteration 7)
Context: spec 7.3 does not list `--smoke`; the plan asks for a definition and not to edit the spec (Iteration 16 documents the flag).
Decision: `play-train --smoke` fits exactly one grid cell per model (`max_iter = 20`, `max_leaf_nodes = 15`, other hyperparameters as in the full grid); the JSON size limit is not enforced (no cell is rejected); `--run-id` is optional (without `--smoke` it is required, as for `train`, and is recorded in `report.json`). Without `--smoke` the size limit is enforced in the selection; if no cell fits, the command exits 1 and writes no `report.json`.
Rejected: smoke that shrinks the data or `min_samples_leaf`; a train-time refusal when the test MSE is not below the baseline (FR-2022 puts that refusal in `play-export`).
Consequences: `play-train` always writes the models and reports `beats_baseline` per model (stdout warning when false); `play-export` refuses. Smoke output is not a releasable model.

## D-019: JSON size estimate used in the selection (Iteration 7)
Context: selection needs the exported JSON size before `play-export` (Iteration 8) exists.
Decision: `play_model.estimate_json_bytes(est, name)` builds the dict `{model_version:1, kind:"gbm-play", model:<name>, features_version:1, feature_names:[29], base_score, trees:[{feature,threshold,left,right,value}]}` with the same tree arrays as the bid Q exporters (`q4_model._head_dict`: leaf = feature -2, thresholds floored to float32 so `Math.fround(x) <= threshold` agrees), serialised with `export.dump_model` (compact, trailing newline), plus `METADATA_RESERVE_BYTES = 4096` for header fields Iteration 8 may add (provenance, metrics). Estimate = bytes of that text + 4096.
Decision (relation to the final file): the estimate is an upper bound of the final file as long as the extra header fields stay under 4096 bytes. Iteration 8 asserts `final_size <= estimate` (the estimate for a model is in `report.json` as `json_bytes_estimate`) and `final_size <= 1,500,000`; it may change the envelope keys but must then keep the tree arrays byte-for-byte as here.
Rejected: a looser formula (nodes x bytes per node); dumping the full model with metrics during training.
Consequences: a cell whose true file would be in (1,500,000 - 4096, 1,500,000] is rejected conservatively.

## D-020: Model directory holds joblib estimators, trained on float32 inputs (Iteration 7)
Context: export must reproduce scikit-learn within 1e-9 and the TS side casts inputs with `Math.fround`.
Decision: `<out>/{trump,notrump,single}.joblib` (one fitted `HistGradientBoostingRegressor` each) and `<out>/report.json`; features are read as float32 (all are integer-valued, so exact) and passed to `fit`/`predict` in `PLAY_FEATURE_NAMES` order (29 columns, also for `trump` and `notrump`, where `no_trump` is constant); `y` stays float64; the state-only baseline is trained on `x[:, :13]` (`state_slice()`) and is not saved. `report.json` has no timings, so the directory is byte-identical across re-runs (one thread).
Rejected: pickling a dict with parameters (the report already carries them); saving the baselines.
Consequences: Iteration 8 loads the three joblib files, reads `report.json` for the chosen cell, and applies the float32 cast to features before comparing predictions.

## D-021: play-export reads decisions from the recorded runs (Iteration 8)
Context: the spec 7.3 command has no data source, yet the parity fixture needs `PlayInput`s and the extract Parquet holds only feature vectors.
Decision: `play-export` also takes `--datasets` (default `<repo>/.data/datasets`) and repeatable `--run-id` (default: the `run_ids` of `report.json`, so the real command needs only `--model`, `--out-dir` and `--datasets`). It samples TEST-split decisions with >= 2 legal cards (`fnv1a32("fx|<game>|<hand>|<step>") % 20 == 0`; smoke keeps all), up to 1,300 candidate rows per (player count, regime) cell, and uses the same decisions for the self-check rows and both fixtures. A run is assumed to hold one player count (recipe 7.4); a missing cell is refused loudly (non-smoke).
Rejected: sampling from the extract (no inputs); a `--features` dir; training rows (held-out rows are a better parity sample).
Consequences: smoke recipes pass `--run-id` because a smoke `report.json` may have no runs; the hash modulus is a module constant tests monkeypatch.

## D-022: --smoke requires explicit fixture paths and refuses the committed ones (R-031) (Iteration 8)
Context: plan R-031 second half.
Decision: non-smoke defaults are `tests/fixtures/play-split-predictions.json` and `tests/fixtures/play-features.json` (spec 7.3); with `--smoke` both `--fixture` and `--features-fixture` are required (exit 1, nothing written) and a path resolving to either default is refused. The committed synthetic fixtures are produced once by hand with explicit paths (CONTEXT.md section 12).
Rejected: only requiring the paths (a typo-free copy of the default would still overwrite).
Consequences: tests and the smoke recipe pass temp paths.

## D-023: Fixture shapes (Iteration 8)
Context: spec asks for TS-recomputable rows incl. expected predictions, and a prediction fixture; 10,000 rows with inputs risk size.
Decision: features fixture = per decision `{input, cards:[{card, features}]}` (input stored once; row = one candidate card; every legal card kept); predictions are NOT repeated there: the prediction fixture holds `{input, legal_cards, regime, predictions{trump,notrump,single}, chosen{split,single}}` for 300 of the same decisions. Integer-valued features are written as ints. Schemas in CONTEXT.md section 12.
Rejected: predictions in every features row (about +1 MB); one entry per card.
Consequences: Iteration 9/12 TS tests recompute features from the features fixture and predictions/argmax from the prediction fixture; `.prettierignore` lists the generated play fixtures (as for the bid fixtures).

## D-024: Model envelope and test hooks (Iteration 8)
Context: D-019 reserved 4096 bytes for header fields.
Decision: envelope = the D-019 keys and tree arrays plus `trained_on` {runs, rows, seed, sklearn, numpy} and `metrics` {test_mse, baseline_test_mse}; the file must be <= 1,500,000 and <= the stored estimate. `export_play(report_hook=, doc_hook=)` are the test hooks (force an MSE, corrupt a tree); the MSE refusal is also tested through the CLI by editing `report.json`.
Rejected: a hook flag on the CLI.
Consequences: Iteration 9's zod schema may ignore `trained_on`/`metrics` (zod objects strip unknown keys) or declare them.

## D-026: Pipeline smoke is a shell script plus an opt-in vitest; eval-plays leg moves to Iteration 13 (Iteration 10)
Context: VC-2027 also asks for `eval-plays --candidate split-play-v1` with shipped models, which do not exist until Iteration 12 (R-032). The repo's pipeline test (`bid-model-smoke.test.ts`) is opt-in (`BID_MODEL_E2E=1`) because CI has no `uv`.
Decision: the chain lives in `scripts/smoke-play-pipeline.sh` (about 26 s, includes the reproducibility comparison); `tests/unit/pipeline/play-model-smoke.test.ts` runs it only with `PLAY_MODEL_E2E=1` and then parses its models and plays a full game; a fast always-on test plays the same game with the committed synthetic models, so `pnpm test` gains about 0.2 s. The `eval-plays` smoke (`gate: not evaluated (partial run) [bid: tree-bid-v3]` plus the per-regime lines) moves to Iteration 13.
Rejected: always-on E2E (needs `uv`, adds about 26 s); training shipped-like models here (Iteration 11/12).
Consequences: Iteration 13 must cover that VC-2027 leg; Iteration 16 documents the smoke command and env var in `docs/`.

## D-027: What reproducibility compares (Iteration 10)
Context: NFR-2005/VC-2020 say extract output and model JSON are byte-identical.
Decision: the script runs extract, train and export twice with `OMP_NUM_THREADS=1` (`random_state` fixed in code) and compares `diff -r` on the Parquet extract, the trained dir (joblib estimators and `report.json`), the exported model JSON and both fixtures. Everything was byte-identical, so no joblib allowance was needed. Same machine only; generation itself runs once (both legs read the same dataset).
Rejected: comparing only JSON.
Consequences: a future change adding timestamps to any of these files breaks the smoke.

## D-028: Governance scan allows the play-feature seed script (Iteration 10)
Context: `bid-model-governance.test.ts` (VC-1566) failed at HEAD: `scripts/make-play-feature-seed.ts` (Iteration 5) names the git-ignored `.data/play-feature-seed.json`; the whole suite had not been run since Iteration 5.
Decision: add that one script to `DATA_DIR_ALLOWED` in the test (it is developer tooling, not app code; the ML/python and `ml/` checks still apply to it).
Rejected: editing the script's path strings (the path is the point of the script); excluding all `scripts/` from the scan.
Consequences: any other script naming `.data/` still fails the scan.

## D-029: VC-2003 made-bid-rate upper bound waived for play1-6p (Iteration 11)
Context: validate on the four runs passes (status OK, `record: plays`, 10,000 games each) but the made-bid rates are 49.4 / 59.3 / 66.5 / 72.0 % for 3/4/5/6 players under `tree-bid-v3+plan-play-v1-explore`; the 6p rate is above FR-2003's 30-70 % band. The rate rises with player count.
Decision: operator waived the upper bound for play1-6p only. It is recorded as WAIVED (never PASS); 3p, 4p, 5p remain PASS. No regeneration, no recipe change; training proceeded on all four runs.
Rejected: regenerating 6p with other settings (recipe change); training on 3p-5p only.
Consequences: the iteration record, `evaluation/data-play1.md` and later reports (cost.md, Iteration 16 docs) must say "WAIVED" for VC-2003.

## D-030: Six-name PLAY_POLICY_NAMES; "three appended names" read as two (Iteration 12)
Context: VC-2021 / BR-2007 say "the three appended names", but only `split-play-v1` and `single-play-v1` are new relative to the registry (`plan-play-v1-explore` was added in Iteration 2).
Decision: `PLAY_POLICY_NAMES` is exactly the six-name list of FR-2000; the new names are appended after `plan-play-v1-explore`.
Rejected: inventing a third name.
Consequences: the assertions in `registry.test.ts`, `plan-play.test.ts`, `to-bid-composition.test.ts` list six names.

## D-031: Bundled model cap 5,000,000 -> 10,000,000 bytes (Iteration 12)
Context: spec 20 NFR-2002 supersedes spec 18's total cap (operator-approved). Bundled models now total 6,393,871 bytes. No test pinned 5,000,000; one doc line (`docs/bid-model.md` 449) did.
Decision: the check is the sum of `src/players/models/*.json` <= 10,000,000 (done by command, not a new test); the doc line got a one-line note. Per-file cap stays 1,500,000 for play models (tested).
Rejected: editing other docs now.
Consequences: wider docs edits wait for Iteration 16.

## D-032: Where the 6-player decision time lives (Iteration 13, resolves R-035)
Context: spec 20 FR-2044/NFR-2001 name "the 6-player decision-time line" of `gate.txt` without defining it.
Decision: it is the candidate row (last row of the table, i.e. `tree-bid-v3+split-play-v1`) of the block that starts `preset: argentina-fidepo  players: 6 `, column `decision ms p50/p95`; the p95 is the number after the slash, e.g. `tree-bid-v3+split-play-v1 ...  0.12 / 1.85` -> 1.85. `parseSixPlayerP95(text)` in `scripts/eval-plays.ts` returns it as a number or `null` when the block is absent (partial or empty file); it reads the row 3 lines below the block header.
Rejected: a separate printed summary line (changes output for the spec's command); the baseline row (NFR-2001 is about `split-play-v1`).
Consequences: Iteration 15 must treat `null` as "no evidence" (do not seat). A wording change of the table breaks the parser (its test pins the shape).

## D-033: Gate line rules for the new candidates (Iteration 13)
Context: FR-2041 gives the criterion and text for split vs `plan-play-v1`; FR-2042 says the single-play pair is report-only; the prior code printed `FR-1906` for any non-default pair.
Decision: candidate `split-play-v1` with any non-ablation baseline except `single-play-v1` prints `FR-2041`; a pair containing `single-play-v1` (as baseline or candidate) prints no gate line (stdout has no trailing verdict); the criterion (points-diff CI low > 0, made-bid diff mean >= 0, all of 3/4/5/6) is the existing one, which matches FR-2041 word for word. Regime lines are printed whenever the candidate is `split-play-v1` or `single-play-v1`.
Rejected: gating `single-play-v1` candidates (spec: its result never changes seating).
Consequences: `split-play-v1` vs `split-play-v1` prints `not met (FR-2041; ...)` for the synthetic check.

## D-034: Regime lines use two decimals; name column widens for 26-char names (Iteration 13)
Context: points per seat per hand differences are around 0.1-1; one decimal (as the per-game columns) would hide them. `tree-bid-v3+single-play-v1` is 26 characters, so `padEnd(26)` glued the name to the made-bid rate.
Decision: regime lines print two decimals; the name column is `max(26, longest name + 1)` for header and rows (unchanged for all other names).
Rejected: widening the column for everyone (changes existing output).
Consequences: none for other candidates.


## D-035: Split-play-v1 is not seated (Iteration 15)
Context: FR-2043 seats `tree-bid-v3+split-play-v1` for argentina-fidepo only if `gate.txt` has `gate: met` and the 6-player candidate p95 <= 2 ms.
Evidence: `gate: not met (FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]`; 6p p95 0.14 ms.
Decision: no source change; `tree-bid-v3+plan-play-v1` stays seated; the rule is pinned by tests (`seat-strategy.test.ts`, `seating-gate.test.ts` with the pure helper in `support/seating-rule.ts`). Nothing at runtime reads gate.txt (BR-2006).
Rejected: seating on the NFR-2001 pass alone (the gate is the condition); a runtime check of gate.txt.
Consequences: Iteration 16 docs describe an unseated policy.
