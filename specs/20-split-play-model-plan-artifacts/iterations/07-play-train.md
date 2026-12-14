# Iteration 7: play-train

Commit: see `git log` (message "Add play-train: trump, no-trump and single value models with baselines").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2007 small data: three test MSEs and three baselines, exit 0 | `OMP_NUM_THREADS=1 uv run bid-model play-train --features <play1-smoke extract> --out <dir> --smoke` (real 20-game recipe: 5,626 rows) and `test_smoke_cli_prints_metrics_and_writes_the_model_directory` (synthetic) | PASS: 3 `test_mse=` / `state_only_baseline_test_mse=` pairs, exit 0 |
| NFR-2005 small recipe: identical model files on re-run | same command run twice into two dirs, `diff -r` (OMP_NUM_THREADS=1); `test_smoke_training_is_reproducible` | PASS: IDENTICAL (3 joblib + report.json) |
| Unit test: selection respects the size limit and tie-break | `uv run pytest tests/test_play_train.py` (`test_selection_respects_the_size_limit`, `..._inclusive`, `..._ties_go_to_the_smaller_file_then_the_earlier_cell`, `test_train_uses_the_injected_size_estimator` with a stub estimator, `test_train_fails_when_no_cell_fits`) | PASS (10 tests) |
| Full pytest | `cd ml/bid-model && uv run pytest` | PASS (117 passed; was 107) |
| ruff / format / ty on new files | `uv run ruff check`, `ruff format --check`, `ty check` on `src/bid_model/play_model.py tests/test_play_train.py` | PASS |
| cli.py no new findings | `ruff check`/`format --check`/`ty check src/bid_model/cli.py` | PASS: 1 / 0 / 0, same as HEAD (the pre-existing E501 at `q-train`) |
| Full-package ruff/format/ty | `uv run ruff check`, `ruff format --check`, `ty check` | WAIVED (D-013): 22 / 1 file / 1, unchanged |
| Larger real set (time, memory) | `play-extract play1-3p --workers 8` then `/usr/bin/time -l play-train --features <f> --out <m> --run-id play1-3p` | 2,816,081 rows: 217 s wall, peak RSS 2.62 GB; all cells fit; winners 400 x 31 |
| Artifacts | CONTEXT.md section 11, DECISIONS D-018..D-020, this file | PASS |

## Real-data result (play1-3p only, read-only dataset, extract in scratch)
| Model | rows train / val / test | chosen cell | test MSE | state-only baseline |
|---|---|---|---|---|
| trump | 1,216,642 / 152,985 / 151,762 | 400 x 31 (836 KB est.) | 19.211 | 20.705 |
| notrump | 1,035,214 / 130,258 / 129,220 | 400 x 31 (837 KB est.) | 18.847 | 20.095 |
| single | 2,251,856 / 283,243 / 280,982 | 400 x 31 (836 KB est.) | 19.129 | 20.457 |
Not the gate (that is Iteration 14); only a sanity check that the pipeline learns beyond the state.

## Files
- Added: `ml/bid-model/src/bid_model/play_model.py`, `ml/bid-model/tests/test_play_train.py`, this record.
- Changed: `ml/bid-model/src/bid_model/cli.py` (subcommand `play-train`, `--features --out --run-id --smoke`), CONTEXT.md, DECISIONS.md.

## Deviations
- None from the scope. Choices on ambiguous points are D-018 (smoke, `--run-id` required without smoke, no train-time baseline refusal) and D-019 (size estimate).

## Gotchas
- A feature is itself called `no_trump`: do not alias a polars expression with that name next to the feature columns (duplicate output name).
- scikit-learn converts float32 input to float64 internally; peak memory is about 2x the float32 train matrix of the largest model (`single`).
- `ty` rejects `echo=str` for a `Callable[[str], None]`; tests use a `quiet` function.
- The 400x31 cell is the winner on real data and its JSON is about 0.84 MB at 1.2M rows; with 2.4M trump rows and 4.6M no-trump rows the files grow but stay far from the 1.5 MB cap in this single-run sample.

## For the next iteration
- Iteration 8 (`play_export.py`): read `<model dir>/{trump,notrump,single}.joblib` and `report.json` (layout and keys in CONTEXT.md section 11). Estimators take 29 float32 columns in `PLAY_FEATURE_NAMES` order, for all three models.
- Write the tree JSON with the same arrays as `q4_model._head_dict(est)` (float32-floored thresholds) inside the envelope of D-019 (`model_version`, `kind`, `model`, `features_version`, `feature_names`, `base_score`, `trees`, plus any provenance within the 4096-byte reserve); assert `final_size <= report.models[name].json_bytes_estimate` and `<= 1,500,000`. Self-check: walk exported trees on 10,000 test rows cast to float32 versus `est.predict`, tolerance 1e-9.
- Refuse (non-zero, nothing written) when `beats_baseline` is false unless `--smoke` (FR-2022). `--smoke` models are one-cell (20 x 15) and have no size cap.
- Real training for Iteration 11: `uv run bid-model play-train --features <dir> --out <dir> --run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p` after `play-extract` of the four runs; expect about 10 min and under 7 GB RSS (measured 217 s / 2.6 GB on 2.8M rows). Set `OMP_NUM_THREADS=1` only for reproducibility checks (slow).
