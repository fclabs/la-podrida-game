# Iteration 5: Training, calibration, export

Commit: see the orchestrator report. Message: `Phase 15 (5/11): decision-tree training, calibration and JSON export`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1535 (known function, test MSE < 0.01; splits clean) | `cd ml/bid-model && uv run pytest` (`test_train.py`) | PASS |
| VC-1536 / FR-1543 (same seed identical metrics, model, sample) | same | PASS |
| VC-1537 (noise: exit 1, marker, no model; `export` refuses one line) | same (`test_train.py`, `test_export.py`) | PASS |
| VC-1538 (delta > 0 for biased cards 5, hit rate not lower; < 500 rows -> 0.0) | same | PASS |
| VC-1539 (valid §7.6, self-check 10,000 rows, tampered threshold -> exit 1, no files) | same | PASS |
| FR-1542 / VC-1565 (three predictors, per-cards_dealt, natural only, 80/10/10 on 10,000 ids) | same | PASS |
| FR-1540 no cell fits -> exit | same | PASS |
| Smoke bytes reproduce (full recipe run twice from the generator) | recipe below, `shasum -a 256` | PASS (identical) |
| Python gate | `cd ml/bid-model && uv run ruff check && uv run ruff format --check && uv run ty check && uv run pytest` | PASS (44 tests) |
| TS gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS |

## Files

Added: `ml/bid-model/src/bid_model/{train,export}.py`, `ml/bid-model/tests/{test_train,test_export}.py`, `tests/fixtures/smoke/{bid-tree-smoke,bid-tree-predictions}.json`, this record.
Changed: `cli.py` (train, export), `tests/helpers.py` (`write_features`), `.prettierignore` (smoke json), `CONTEXT.md`, `DECISIONS.md` (D-011..D-014).

## Deviations

`train --run-id` added (D-011); not in the plan's CLI form. The committed-pair test lives in `test_export.py`.

## Gotchas

NumPy 2 downcasts a Python-float threshold when compared with `np.float32`; convert to `float` first. Ruff B905 wants `zip(strict=)`.

## For the next iteration

- Smoke recipe (from the repo root, `$T` any temp dir):
  `pnpm generate-data run --run-id smoke --preset argentina-fidepo --players 5 --games 400 --shard-size 200 --record bids --strategies baseline-v1,baseline-v1,baseline-v1,baseline-v1,baseline-v1 --workers 1 --out $T/ds`; then in `ml/bid-model`: `uv run bid-model extract --run-id smoke --datasets $T/ds --out $T/feat`; `uv run bid-model train --features $T/feat --out $T/model --run-id smoke --smoke`; `uv run bid-model export --model $T/model --out ../../tests/fixtures/smoke/bid-tree-smoke.json --fixture ../../tests/fixtures/smoke/bid-tree-predictions.json --smoke`. Result: 21,004 natural rows, 64 leaves (127 nodes), 5,210-byte model, 200-row fixture (23,992 bytes), test MSE 0.7225, ratio 0.596. SHA-256: model `558c0b01...48013`, fixture `ce874bad...aa179`.
- Model file (§7.6) keys in order: `model_version` (1), `features_version` (1), `feature_names` (29), `tree` {`feature`,`threshold`,`left`,`right`,`value`} (node-indexed; leaf `feature=-2`, `left=right=-1`, leaf `threshold=-2`), `calibration` (`{"<cards_dealt>": float}` with a key for every cards_dealt in the data, 1..10 for smoke; offsets are tenths), `trained_on` {`runs`,`rows`,`seed`,`sklearn`,`numpy`}, `metrics` {`test_mse`,`test_mae`,`test_hit_rate`}. Compact JSON, one line, trailing newline. Smoke `trained_on.runs = ["smoke"]`.
- Prediction fixture: `{"features_version":1,"rows":[{"features":[29 numbers in FEATURE_NAMES order],"prediction":float}, ...]}`, `prediction` = raw scikit-learn `predict` (no calibration). Int features serialize as ints, floats as JSON floats; compare with `Math.fround(x[feature]) <= threshold` (D-012).
- JSON size: about 41 bytes per node (about 82 per leaf, since nodes = 2 x leaves - 1); 4,096 leaves should be 340-500 KB, under the 600 KB cap (train enforces it on the real bytes).
- Iteration 9: `train --features <dir> --out <dir> --run-id bid-3p --run-id bid-4p --run-id bid-5p --run-id bid-6p`, then `export --model <dir> --out src/players/models/bid-tree-v1.json` (default fixture `tests/fixtures/bid-tree-predictions.json`); `test-sample.parquet` has `game_id, hand_index, seat`, features, `y`, `prediction`.
- Iteration 6 TS parity tests: read the pair list `[smoke model, smoke fixture]`; walk with `Math.fround`; `calibration[String(cardsDealt)] ?? 0`.
