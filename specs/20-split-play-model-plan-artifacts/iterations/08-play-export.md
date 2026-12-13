# Iteration 8: play-export

Commit: see `git log` (message "Add play-export: tree JSON models, parity self-check and fixtures").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2008 MSE equal to baseline: non-zero exit, nothing written | `cd ml/bid-model && uv run pytest tests/test_play_export.py -k mse_equal` (CLI on a copy of the model dir with `notrump.test_mse = baseline_test_mse`; `--smoke` then exits 0) | PASS |
| VC-2008 corrupted tree: self-check fails, non-zero, nothing written | `uv run pytest tests/test_play_export.py -k corrupted_tree` (`doc_hook` adds 1.0 to tree 0 leaves; checked with and without `--smoke`) | PASS (`BidModelError ... differ from scikit-learn`) |
| VC-2008 normal smoke export exits 0 | `uv run pytest tests/test_play_export.py -k smoke_export`; by hand on `play1-smoke` (command in CONTEXT.md section 12): exit 0, "checked 2130 rows OK", max diff 0 | PASS |
| Non-smoke: 10,000-row self-check, all counts and both regimes | `uv run pytest tests/test_play_export.py -k writes_models` ("checked 10000 rows OK", rows >= 10,000, 8 cells, 300 prediction cases); `-k too_few_rows` and `-k smoke_export` (coverage refusals) | PASS |
| R-031 smoke needs explicit fixture paths, never the committed ones | `uv run pytest tests/test_play_export.py -k smoke_requires` | PASS |
| VC-2009 partial: files expose `features_version` 1 and `feature_names` == `PLAY_FEATURE_NAMES`; sizes <= 1,500,000 | `uv run pytest tests/test_play_export.py -k committed_synthetic` (and `-k writes_models` for exported files); sizes 12,275 / 10,640 / 20,470 B | PASS |
| VC-2009 partial: layout accepted by `treeSchemaFor(PLAY_FEATURE_NAMES.length)` | throwaway `pnpm tsx /private/tmp/claude-501/s/046201403087/scratchpad/tree-check.ts` (imports `treeSchemaFor` and `PLAY_FEATURE_NAMES`, parses every tree of the three synthetic files, checks `features_version`, `feature_names`) | PASS: `trump OK 20 trees`, `notrump OK 20 trees`, `single OK 20 trees` |
| Extra: TS recomputes the committed features fixture | throwaway `pnpm tsx .../scratchpad/feat-check.ts` (`playFeatures(input, card)` vs stored vectors) | PASS: 2,130 rows, max diff 0 |
| Full Python tests | `cd ml/bid-model && uv run pytest` | PASS (126 passed; was 117) |
| ruff / format / ty on new files | `uv run ruff check`, `ruff format --check`, `ty check` on `src/bid_model/play_export.py tests/test_play_export.py` | PASS |
| cli.py no new findings | same three commands on `src/bid_model/cli.py` | PASS: ruff 1 (pre-existing E501, now line 192), format 0, ty 0 = HEAD |
| Full-package ruff/ty | | WAIVED (D-013), unchanged |
| TS | `pnpm typecheck && pnpm lint` | PASS (after adding the play fixtures to `.prettierignore`; no TS source changed) |
| Artifacts | CONTEXT.md section 12, DECISIONS D-021..D-024, this file | PASS |

## Files
- Added: `ml/bid-model/src/bid_model/play_export.py`, `ml/bid-model/tests/test_play_export.py`, `tests/fixtures/play-synthetic-model-{trump,notrump,single}.json`, `tests/fixtures/play-synthetic-predictions.json`, `tests/fixtures/play-synthetic-features.json`, this record.
- Changed: `ml/bid-model/src/bid_model/cli.py` (subcommand `play-export`, fixture path guard), `.prettierignore` (generated play fixtures), CONTEXT.md, DECISIONS.md.

## Fixture sizes (committed)
models 12,275 + 10,640 + 20,470 B; `play-synthetic-features.json` 350,998 B (2,130 rows); `play-synthetic-predictions.json` 250,666 B (300 cases). Real fixtures estimated at about 2 MB + 0.25 MB (below ~3 MB; no compression proposed).

## Deviations
- The command gets extra optional arguments `--datasets` and `--run-id` (D-021): the spec 7.3 signature has no source for the `PlayInput`s the parity fixture needs. Run ids default from `report.json`.
- The features fixture rows do not carry predictions (D-023); the prediction fixture holds them for 300 of the same decisions.
- `--smoke` also refuses the committed default fixture paths (D-022).
- `.prettierignore` extended (precedent: bid fixtures).

## Gotchas
- `export_play` reads `SAMPLE_MODULUS` at call time; tests monkeypatch it to 1 because the synthetic runs are small.
- The early stop while sampling assumes one player count per run; a mixed run would be refused by the coverage check, not silently accepted.
- Smoke models are 20 trees; max walker-vs-scikit-learn difference is exactly 0 (float32 inputs, same leaf values).
- Hand-made fixtures come from `play1-smoke` (read-only dataset in the frozen copy), 3 players only; the TS tests of Iteration 9 therefore cover only 3-player decisions with them.

## For the next iteration
- Iteration 9 loads `play-<m>-v1.json` with a zod schema: top-level keys `model_version, kind ("gbm-play"), model, features_version, feature_names, base_score, trees, trained_on, metrics` (schema in CONTEXT.md section 12); reuse `treeSchemaFor(PLAY_FEATURE_NAMES.length)` and `walkEnsemble(base, trees, x, true)` (float32 cast).
- Test data: the three `tests/fixtures/play-synthetic-model-*.json` and `play-synthetic-predictions.json` (cases give `input` = `PlayInput`, `legal_cards`, `regime`, per-model `predictions`, `chosen.split` / `chosen.single`, ties to the first legal card) and `play-synthetic-features.json` (`playFeatures` parity, already verified in TS once).
- Iteration 12 export command for the real models is in CONTEXT.md section 12; it needs `--datasets` pointing at the frozen copy and writes `tests/fixtures/play-features.json` and `play-split-predictions.json` by default.
