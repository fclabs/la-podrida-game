# Iteration 7: `q4-export` and the TypeScript reference check

## Criteria results
- PASS VC-1811: `cd ml/bid-model && uv run pytest tests/test_q4_export.py` (6 passed): export of a synthetic trained pair (30,000 games, >= 10,000 test rows, grid-small) writes both files; output equals q4-model.json byte for byte; the message reports `checked 10000 rows OK`; corrupting `heads.tricks.trees[0].threshold[0]` to 1e9 before the check exits 1 through `main`, both outputs are absent, stderr says `differs from scikit-learn`; missing `q4-estimators.joblib` exits 1 with no outputs; fixture values equal `walk_q` on float32 rows and `chosen` is the best score (ties lower).
- PASS VC-1812 (reference half): `pnpm vitest run tests/unit/players/bid-q4.test.ts tests/unit/players/bid-q4-export-fixture.test.ts tests/unit/players/frozen-models.test.ts`: 26 passed; on the synthetic pair, 200 decisions: both heads within 1e-9 for every legal bid, scores within 1e-9, TS choice equals the Python choice (several distinct bids); the Python-written model parses with `parseBidQ4Model`. The real pair is picked up automatically when `src/players/models/bid-q-v4.json` and `tests/fixtures/bid-q4-predictions.json` both exist (Iteration 9).
- PASS `cd ml/bid-model && uv run pytest`: 84 passed (78 before). Synthetic files regenerate byte-identically (`OMP_NUM_THREADS=1 BID_Q4_WRITE_SYNTHETIC=1 uv run pytest`, shasum compared twice).
- PASS `pnpm typecheck`, `pnpm lint` (eslint + prettier). PASS `uv run ruff check`/`ruff format --check` on q4_model.py, test_q4_export.py, tests/helpers.py; cli.py only the pre-existing E501 at `train_q(`; `uv run ty check`: only pre-existing q_model.py diagnostics.
- PASS artifacts: CONTEXT.md, DECISIONS.md D-006, this record.

## Commit
SHA: see `git log` (`Spec 18: q4-export with scikit-learn reference check`).

## Files
Added: `ml/bid-model/tests/test_q4_export.py`, `tests/unit/players/bid-q4-export-fixture.test.ts`, `tests/fixtures/bid-q4-synthetic-model.json`, `tests/fixtures/bid-q4-synthetic-predictions.json`, this record. Changed: `ml/bid-model/src/bid_model/q4_model.py` (export_q4, estimator saving), `cli.py` (q4-export), `ml/bid-model/tests/helpers.py` (`write_q4_features` gains `bid_span`, `bid_low`, defaults unchanged), `.prettierignore`, CONTEXT.md, DECISIONS.md.

## Deviations
- Added `--features` (spec 7.3 completion) and the `q4-estimators.joblib` mechanism: D-006. test_q4_train.py was not changed.
- The committed synthetic pair is regenerated only with `BID_Q4_WRITE_SYNTHETIC=1`; a normal run never writes into the repo.
- With fewer than 10,000 test rows export checks all of them (real data always has more).

## Gotchas
- The fixture's `input` are random seeded situations (as in `export_q`), not dataset rows.
- joblib pickles of the real estimators will be large (tens of MB); `.data/` is not tracked.
- Only head predictions are compared across languages; ties are exact because equal leaves give equal sums.

## For the next iteration
- Real-data sequence (Iteration 9), from `ml/bid-model`, with `OMP_NUM_THREADS=1` on train for the byte-identical guarantee:
  `uv run bid-model q4-extract --run-id q4-3p --run-id q4-4p --run-id q4-5p --run-id q4-6p --out ../../.data/features/q4`
  `OMP_NUM_THREADS=1 uv run bid-model q4-train --features ../../.data/features/q4 --out ../../.data/models/q4 --run-id q4-3p --run-id q4-4p --run-id q4-5p --run-id q4-6p --report-variants`
  `uv run bid-model q4-export --model ../../.data/models/q4/q4-model.json --features ../../.data/features/q4 --out ../../src/players/models/bid-q-v4.json --fixture ../../tests/fixtures/bid-q4-predictions.json`
- Saved estimators: `.data/models/q4/q4-estimators.joblib` (next to q4-model.json). Fixture: `tests/fixtures/bid-q4-predictions.json` (shape in CONTEXT). After export, `pnpm vitest run tests/unit/players/bid-q4-export-fixture.test.ts` runs the real pair too.
- Registering `tree-bid-v4` (Iteration 9) must update the pinned `STRATEGY_NAMES` lists (see CONTEXT) and the model size check (NFR-1802).
