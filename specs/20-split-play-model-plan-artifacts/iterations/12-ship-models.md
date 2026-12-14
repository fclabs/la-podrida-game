# Iteration 12: export, register and pin the models

Commit: see `git log` ("Ship split and single play models and register split-play-v1 / single-play-v1").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| Export, no refusal | `uv run bid-model play-export --model .data/models/play1 --out-dir ../../src/players/models --datasets <datagen-split-play/datasets> --fixture ... --features-fixture ...` | PASS (3 models written; walker diff 0; 10,000-row self-check OK) |
| VC-2004 | `pnpm vitest run tests/unit/players/play-models-shipped.test.ts` | PASS (10,407 rows, 3-6 players, both regimes, lead and void present; max diff <= 1e-9) |
| VC-2009 | same | PASS (each <= 1,500,000, loads, features_version 1, names = PLAY_FEATURE_NAMES) |
| VC-2010 / VC-2014 real models | same (registered policies vs fixture argmax, 300 cases; predictPlay <= 1e-9) | PASS |
| VC-2000 | registry.test.ts, plan-play.test.ts, to-bid-composition.test.ts, play-models-shipped.test.ts | PASS (six names) |
| VC-2021 | `git status` / `git diff` | PASS (no golden fixture or STRATEGY_NAMES line touched; only the PLAY_POLICY_NAMES assertions gained the two names) |
| VC-2022 first half | appended a space to `play-trump-v1.json`, ran the pin test, restored | PASS (pin test failed `has the pinned sha256`; file restored, hash identical). Name changes fail the `toEqual` name assertions. |
| VC-2020 partial | `wc -c src/players/models/*.json`; `git diff -- package.json ml/bid-model/pyproject.toml` | PASS (6,393,871 <= 10,000,000; dependency diff empty) |
| typecheck, lint | `pnpm typecheck && pnpm lint` | PASS |
| build | `pnpm build` | PASS (`pnpm measure:bundle` reports JS/woff2 only) |
| Full tests | `pnpm test` | PASS (185 files passed, 1 skipped; 2723 tests passed, 4 skipped) |
| Python | `cd ml/bid-model && uv run pytest` | PASS (126 passed) |

## Sizes and sha256
- play-trump-v1.json 831,989 `ef31ee7147abd32a6f6714db0715a2961ddd00d9b77676a6750ce2957396488c`
- play-notrump-v1.json 833,611 `589cfa52b73f2aac67921f1fc6cae6645b71947f629a141d8831cb7e5f9b4123`
- play-single-v1.json 832,503 `24cbcb7b20431a87ab9c4165cefd0da06a22a5c919b644b815f78a697dea2536`
- `tests/fixtures/play-features.json` 2,002,591 B (below 3 MB); `tests/fixtures/play-split-predictions.json` 228,590 B.

## Files
Added: the three model JSONs, the two fixtures, `tests/unit/players/play-models-shipped.test.ts`, this record. Changed: `src/players/registry.ts`, `tests/unit/players/{registry,plan-play,to-bid-composition,frozen-models}.test.ts`, `docs/bid-model.md` (one line), `CONTEXT.md`, `DECISIONS.md`. `.prettierignore` needed no change (Iteration 8 already lists the fixtures).

## Deviations
- "Three appended names" (VC-2021) treated as two new names; six-name list (D-030).
- 5,000,000 cap pinned only in `docs/bid-model.md` line 449; updated with a note (D-031). No test pinned it.
- Seating: `src/service/game-service.ts` still seats `tree-bid-v3+plan-play-v1` (line 197).

## For the next iteration (13)
- `getStrategy('tree-bid-v3+split-play-v1')` and `...+single-play-v1` now resolve; add them to `eval-plays` (candidate leg of VC-2027, D-026).
- Other docs (`card-play-model.md`, `architecture.md`, `development.md`) are untouched: Iteration 16.
- A vitest run of the player tests takes about 6 min (frozen-models transcripts); run in the background.
