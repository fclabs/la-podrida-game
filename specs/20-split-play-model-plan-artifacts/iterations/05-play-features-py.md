# Iteration 5: play features in Python, cross-language parity

Commit: see `git log` (message "Add per-card play features (Python) with TypeScript parity check").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2004 (partial) | `pnpm tsx scripts/make-play-feature-seed.ts` then `cd ml/bid-model && uv run pytest tests/test_play_features.py` | PASS: 14,274 decisions, 62,279 vectors, player counts 3-6, both regimes, leads, void followers, no-trump; max difference <= 1e-9 (test asserts) |
| Python checks on new/touched files | `cd ml/bid-model && uv run ruff check <files> && uv run ruff format --check <files> && uv run ty check <files>` with files `src/bid_model/io.py src/bid_model/play_features.py tests/test_play_features.py tests/helpers.py tests/test_extract.py` | PASS |
| Full-package ruff/format/ty | `uv run ruff check`, `uv run ruff format --check`, `uv run ty check` | WAIVED by the operator (D-013): pre-existing at HEAD, in `q_model.py`/`cli.py` only: 27 ruff errors, 1 format issue, 1 ty error |
| Full pytest | `cd ml/bid-model && uv run pytest` | PASS (95 passed; was 94 + 1 failing before D-012) |
| TypeScript | `pnpm typecheck && pnpm lint` | PASS |
| Artifacts | CONTEXT.md section 9, DECISIONS D-012..D-014, this file | PASS |

## Files
- Added: `ml/bid-model/src/bid_model/play_features.py`, `ml/bid-model/tests/test_play_features.py`, `scripts/make-play-feature-seed.ts`, this record.
- Changed: `ml/bid-model/src/bid_model/io.py` (generator 4), `ml/bid-model/tests/helpers.py`, `ml/bid-model/tests/test_extract.py` (pins 3 -> 4), CONTEXT.md, DECISIONS.md.
- Not committed: `.data/play-feature-seed.json` (git-ignored scratch, ~17 MB).

## Deviations
- Operator-approved extras: D-012 (generator version in `io.py`, needed by Iteration 6) and D-013 (full-package lint waiver).
- Seed file is subsampled (stride 10) and grouped per decision (D-014). The script defaults to 75 games per player count (300 games).
- `tests/helpers.py` changed only for the generator-version default; the test imports `REPO_ROOT` from it.

## Gotchas
- The parity test skips (with a message) when `.data/play-feature-seed.json` is missing; regenerate before relying on it.
- Python reads `row` and `input` of each seed entry and checks both give the same `PlayInput` and vector, so the row mapping is covered.
- Values are all integers/flags as floats; comparisons are exact in practice (tolerance 1e-9).
- Hand-built Python cases copy the numbers of Iteration 4's TS tests (lead, follower with void after, void follower, 6-player no-trump).

## For the next iteration
- Iteration 6 (`play_extract.py`): build rows with `PlayInput.from_mapping(row)` for each `decisions` row (`legal_move_ids` prefix stripped inside), then `play_features(inp, card)` for the chosen card; drop rows with a single legal move; regime = `trump_card is None`; label `y = hand_points`. The state-only baseline is `PLAY_FEATURE_NAMES[state_slice()]`.
- Extraction now accepts generator 4 runs (D-012); `datagen-split-play` datasets validate before use.
- Features are slow in pure Python (O(unseen x hand) per candidate); consider per-decision reuse if extraction of millions of rows is too slow.
