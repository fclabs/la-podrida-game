# Iteration 6: `q4-extract` and `q4-train` (Python)

## Criteria results
All commands from `ml/bid-model`; the synthetic data is `write_q4_features` / `write_run` + `q_row` in `tests/helpers.py`.
- PASS VC-1807: `uv run pytest tests/test_q4_train.py -k "byte_identical or lowered_cap or no_pair or select_pair"`: two subprocess runs of `python -m bid_model.cli q4-train --grid-small --seed 3` with `OMP_NUM_THREADS=1` write identical bytes; with the cap at the median pair size 0 < fitting < 64 pairs and the written file equals the lowest-score fitting pair (size equals the computed size); `select_pair` unit tests cover the winner under a cap and ties (smaller file, then earlier cell); a cap of 100 bytes exits 1 through `main`, writes `train-failed.txt`, no `q4-model.json`.
- PASS VC-1808: `-k split` and `row_counts`: 1,000 ids `game-<i>` equal `fnv1a32(id) % 100` (plus a SHA-256 literal of the bucket list); a changed/repeated/dropped game leaves every other game's bucket; `q4-metrics.json` row counts equal the counts of the fnv split.
- PASS VC-1809: `-k "replaced_by_v3 or beats_v3"`: candidate overridden with the v3 predictions raises `offline gate failed`, no `q4-model.json`, `train-failed.txt` written; same through the command with an exact (oracle) v3 stub, exit 1; on the signal dataset `MSE(v4) < MSE(v3)` is printed as `gate (a)` / `gate (b)` and the file is written.
- PASS VC-1810: `-k calibration`: ten `decile` lines with predicted, observed, rows, gap, and ` *` for deciles with >= 1,000 rows (`calibration()` checked on 20,000 rows: 2,000 per decile, gap = |pred - obs|).
- PASS VC-1816: `-k report_variants`: `variant A/B/C ... test MSE: x` printed, C string equals the `gate (a)` number and `result.variants['C'] == test_mse_v4`; not printed without the flag.
- PASS VC-1820: `tests/test_q4_extract.py::test_extract_ignores_hidden_columns`: hidden_* real, garbage text, or absent give byte-identical parquet.
- PASS file shape: `test_model_json_has_the_shape_the_typescript_parser_expects` (key order and per-tree arrays as in `tests/unit/support/q4-synthetic-model.ts`, 49 names, leaf -2, indices in range, float32-representable thresholds, play_policy, trained_on).
- PASS `uv run pytest`: 78 passed (59 before). PASS `uv run ruff check` and `ruff format --check` on q4_model.py, test_q4_extract.py, test_q4_train.py, helpers.py (clean); cli.py: only the old E501 at `train_q(` remains (pre-existing, fmt: skip block). `uv run ty check`: only the pre-existing `q_model.py:247` diagnostic.
- PASS artifacts: CONTEXT.md, DECISIONS.md D-005, this record. No TS change, no dependency change.

## Commit
SHA: see `git log` (`Spec 18: q4-extract and q4-train (two heads, joint grid, offline gate)`).

## Files
Added: `ml/bid-model/src/bid_model/q4_model.py`, `tests/test_q4_extract.py`, `tests/test_q4_train.py`, this record. Changed: `ml/bid-model/src/bid_model/cli.py` (new subcommands and import only), `ml/bid-model/tests/helpers.py` (additions: `q_row`, `write_q4_features`, `constant_q_model`), CONTEXT.md, DECISIONS.md.

## Deviations
- `--grid-small` also lowers `min_samples_leaf` to 20 and uses `max_iter {5,10}`, leaves {4,8}, lr {0.1,0.3} (tests only); `--max-bytes` and `--v3-model` are extra test knobs.
- No "played-bid flag" column: as in q-extract every kept row is the played bid.
- `l2_regularization=1.0` (v2/v3 recipe) and float32 handling: see D-005.
- v3 predictions for gate (b) use a vectorized float64 walker (`_walk_many`) instead of `walk_q` per row (millions of rows); same trees and semantics, checked equal to `walk_q` through the oracle test and the 1e-9 self-check uses `walk_q`.

## Gotchas
- `q4-extract --fraction` defaults to 0.4 as q-extract: tiny synthetic runs need `--fraction 1`.
- Rough runtime hint only (single thread, 200k synthetic rows x 49 features): one fit with max_iter 400 / 31 leaves ~7 s, 800 / 127 leaves ~23 s. Extrapolating linearly to the real train split (roughly 8M rows) gives minutes to ~15 min per fit at one thread, 24 fits in the order of hours; multithreading shortens it. Not a measurement of the real run.
- The sklearn estimators are not kept; `q4-metrics.json` has params and metrics only.

## For the next iteration
- Iteration 7 (`q4-export`): read `q4-model.json` (layout in CONTEXT / D-004 / D-005); to compare against scikit-learn you need predictions of the chosen estimators on the float32-cast test rows (`x.astype(float32).astype(float64)`), so either refit with the params in `q4-metrics.json` (`t_params`, `m_params` = [max_iter, leaves, lr], same seed, grid min_samples_leaf 200, l2 1.0, early_stopping False) or have the plan's chosen mechanism save them. Head M reference = `decision_function` (raw log-odds), not `predict_proba`.
- `test_extract` features live in `--features DIR` parquet files with columns `game_id`, 49 feature names, `hand_tricks_won`, `hand_points`, `made`; split with `q_model._split`.
