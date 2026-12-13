# Iteration 9: play model loader and split-play-v1 / single-play-v1

Commit: see `git log` (message "Add play model loader and split-play-v1 / single-play-v1 policy factories").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2010 argmax of regime model on the predictions fixture, legal, ties first | `pnpm vitest run tests/unit/players/split-play.test.ts` (`VC-2010`: every >= 2-move case of the 300; also asserts `chosen.split`; tie reorder check) | PASS |
| VC-2011 one legal move, 0 model reads; `playedTricks: null` = `to-bid-v1` | same file (`VC-2011`, Proxy read counter) | PASS |
| VC-2012 determinism, rng never read | same file (`VC-2012`, rng that throws and counts) | PASS |
| VC-2013 spanish-40 -> `UnsupportedDeckError`; bad model JSON -> `PlayModelError` | `split-play.test.ts` (`VC-2013`) and `play-model.test.ts` (missing `feature_names`/`features_version`/`base_score`/`trees`/`kind`, wrong version, wrong names, corrupted tree) | PASS |
| VC-2014 `single-play-v1` = argmax of single model, both regimes | `split-play.test.ts` (`VC-2014`, also `chosen.single`) | PASS |
| VC-2023 regime from `trumpSuit` only, every french-52 preset | `split-play.test.ts` (`VC-2023`: argentina-fidepo, gamerules, mexico-bazas); `cd ml/bid-model && uv run pytest tests/test_play_extract.py` | PASS (12 passed) |
| Features fixture parity recomputed in TS (committed) | `play-model.test.ts`: 2,130 rows within 1e-9; 300 prediction cases x 3 models within 1e-9 | PASS (added) |
| typecheck, lint | `pnpm typecheck && pnpm lint` | PASS |
| players tests incl. layer boundaries | `pnpm vitest run tests/unit/players tests/unit/layer-boundaries.test.ts` | PASS (28 files, 328 passed, 2 skipped, 351 s) |

## Files
Added: `src/players/models/play-model.ts`, `src/players/policies/split-play.ts`, `tests/unit/players/play-model.test.ts`, `tests/unit/players/split-play.test.ts`, `iterations/09-split-play-policy.md`. Changed: `CONTEXT.md`. Deleted: none. `bid-q-model.ts`, registry, goldens, `package.json`: untouched. DECISIONS.md: no new decision (D-025 is still the last).

## Deviations
- The policy file is under `policies/` (as the plan allows), not `strategies/`.
- A third test file for fixtures was not needed; no support helper added (the view/knowledge builder lives in `split-play.test.ts`).
- `parsePlayModel` also validates tree structure (`treeSchemaFor(29)`), stronger than the minimum scope.

## Gotchas
- `walkEnsemble` already takes a `float32` flag and was already exported; nothing changed in `bid-q-model.ts`.
- `toBidPolicy` is called with the real `rng` argument because it ignores it; the tests' throwing rng proves no read.
- Forced single move is checked before the deck and history checks (a spanish-40 forced move does not throw).

## For the next iteration
- Iteration 10 (smoke): build `createSplitPlayPolicy` from models parsed with `parsePlayModel(JSON.parse(...))`; models must be passed as `{ trump, notrump }` (the loader does not check `model` against the slot).
- Iteration 12 registers the names: `createSplitPlayPolicy({trump, notrump})` and `createSinglePlayPolicy({single})` return `PlayPolicy` objects named `split-play-v1` / `single-play-v1`; append in `PLAY_POLICIES` after `plan-play-v1-explore` and update pinned lists.
- A real-fixture parity test (`play-features.json`, `play-split-predictions.json`) can reuse the interfaces in `play-model.test.ts` / `split-play.test.ts` with the file names swapped.
- Decision time not measured yet; if p95 > 2 ms at 6 players, per-card candidate features are the first place to look.
