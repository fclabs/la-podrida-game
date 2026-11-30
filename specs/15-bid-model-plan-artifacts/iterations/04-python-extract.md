# Iteration 4: Python project, feature extraction

Commit: see the orchestrator report. Message: `Phase 15 (4/11): ml/bid-model project and feature extraction`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1530 (2-shard real run: 2,100 rows = 2x10x105, 36 columns in order; hand-computed trump-ace row) | `cd ml/bid-model && uv run pytest` (`test_extract.py`) | PASS |
| VC-1531 (hidden_* removed -> identical bytes; non-bid rows skipped) | same | PASS |
| VC-1532 (same seed identical, other seed differs, `--max-rows 100` of 1,000 -> 100; to-bid in `bidplay/`; null play_mode dropped and counted) | same | PASS |
| VC-1533 Python half (200 rows within 1e-9, no-trump, dealer, D-007 edges) | same (`test_features.py`) | PASS |
| fnv1a32 pinned pairs (7) | same | PASS |
| VC-1534 (generator_version 2; altered shard; missing manifest -> exit 1, one line, no output dir) | same | PASS |
| Python gate | `cd ml/bid-model && uv run ruff check && uv run ruff format --check && uv run ty check && uv run pytest` | PASS (25 tests) |
| CLI by hand | `uv run bid-model extract --run-id t --datasets <ds> --out <out>` (rc 0; bad run rc 1; no args rc 1) | PASS |
| TS gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS |

## Files

Added: `ml/bid-model/{pyproject.toml,uv.lock,.python-version}`, `ml/bid-model/src/bid_model/{__init__,features,io,extract,cli}.py`, `py.typed`, `ml/bid-model/tests/{__init__,helpers,conftest,test_features,test_extract}.py`, this record.
Changed: `.prettierignore` (`ml/`), `eslint.config.mjs` (global ignore `ml/`), `CONTEXT.md`, `DECISIONS.md` (D-008..D-010).

## Deviations

`eslint.config.mjs` edited (not in Touches): eslint walked `ml/bid-model/.venv` (scikit-learn ships a `.js` file) and `pnpm lint` failed; `ml/` added to its global ignores. `.gitignore` already covered `.venv`, `__pycache__`, `.pytest_cache`, `.ruff_cache`.

## Gotchas

- After the first `uv sync` (run before `src/` existed) pytest could not import `bid_model`; `pythonpath = ["src"]` makes it robust.
- `uv run ty check` needs no config; ruff `E501` applies to docstrings (88).
- polars 2.2.0: `read_ndjson(bytes, schema=partial)` drops unlisted columns.
- Real tiny run: 1,055 natural + 1,045 to-bid rows of 2,100.

## For the next iteration

- Layout: `<out>/natural/part-NNNNN.parquet` (<= 1,000,000 rows each), `<out>/bidplay/<run_id>-<shard>.parquet`. Read with `pl.read_parquet(dir/"*.parquet")` or `pl.scan_parquet`.
- Columns (36): `game_id, hand_index, seat, play_mode`, 29 features (`bid_model.features.FEATURE_NAMES`), `y`. Floats: `fair_share, unclaimed_per_bidder, mean_bid_before, est_baseline`; all others i64. Reuse `bid_model.features.{fnv1a32, round_half_up, FEATURE_NAMES}` for the split, calibration and the `est_baseline` predictor; `bid_model.io.BidModelError` + `cli.main` (add subcommands `train`, `export` to `build_parser`; errors print `bid-model: <problem>`, exit 1).
- Working commands (from `ml/bid-model`): `uv sync`; `uv run bid-model extract --run-id bid-5p --out ../../.data/features`; gate `uv run ruff check && uv run ruff format --check && uv run ty check && uv run pytest`.
- Tiny dataset inside a test: session fixture `tiny_run` in `tests/conftest.py` (runs `pnpm generate-data run --run-id t --preset argentina-fidepo --players 5 --games 20 --shard-size 10 --record bids --strategies baseline-v1 x5 --workers 1 --out <tmp>`, returns `(datasets, "t")`); or `tests.helpers.write_run(datasets, run_id, [[bid_row(...), ...], ...])` for a synthetic run with chosen rows (`bid_row(game, seat, play_mode, y, hand, hidden)`). For train tests, better to write feature parquet directly (columns above) into `<dir>/natural/`.
- scikit-learn is 1.7.2, numpy 2.5.5, polars 2.2.0 (record in `trained_on`).
