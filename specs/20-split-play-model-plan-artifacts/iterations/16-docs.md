# Iteration 16: documentation and final verification

Commit: see `git log` ("Document split-play-v1 pipeline, evaluation and outcome"). Docs and artifacts only; no code change.

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2019 files | `ls specs/20-split-play-model-plan-artifacts/evaluation/` | PASS (`gate.txt`, `single-vs-split.txt`, `cost.md`, plus `data-play1.md`, `data-recipe.md`, `training-report.md`) |
| VC-2019 numbers and outcome in docs | `docs/card-play-model.md` section 9 (gate line verbatim, per-count table, per-regime table, single-vs-split, decision time, sizes, cost, NOT SEATED) | PASS |
| VC-2019 standalone | `grep -n "specs/\|plan-artifacts\|Iteration" docs/{card-play-model,development,architecture}.md` against `git show HEAD:docs/<f> \| grep -n ...` | PASS (pre-edit hits 1 / 0 / 0, post-edit 1 / 0 / 0; the one hit is the old line 196 about spec 17 evidence, unchanged). Extra grep for `spec 20`, `D-0NN`, `artifact` in the four docs: none (removed the `spec 20, D-031` mention in `docs/bid-model.md`) |
| VC-2021 | `git diff e2a6d12 --stat -- tests/fixtures/plan-play-golden.json tests/fixtures/plan-play-v2-golden.json` | PASS (empty). `STRATEGY_NAMES` `toEqual` assertion untouched (diff has only an import and a `not.toContain('split-play-v1')`). `PLAY_POLICY_NAMES` assertions: `['to-bid-v1','plan-play-v1','plan-play-v2']` plus `'plan-play-v1-explore','split-play-v1','single-play-v1'` appended, in `registry.test.ts`, `plan-play.test.ts`, `to-bid-composition.test.ts` |
| VC-2020 sizes | `cat src/players/models/*.json \| wc -c`; `wc -c src/players/models/play-*.json` | PASS (6,393,871 <= 10,000,000; 831,989 / 833,611 / 832,503 <= 1,500,000) |
| VC-2020 deps | `git diff e2a6d12 --stat -- package.json ml/bid-model/pyproject.toml` | PASS (empty) |
| VC-2020 p95 documented | `docs/card-play-model.md` 9.6 | PASS (6 players: p50 0.05 / p95 0.14 ms vs 0.47 / 1.14 ms baseline) |
| Smoke recipe as documented | `scripts/smoke-play-pipeline.sh <scratch>/smoke16` | PASS (exit 0, 25 s, legs byte-identical, last line `smoke-play-pipeline: OK ...`) |
| Opt-in E2E test as documented | `PLAY_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline/play-model-smoke.test.ts` | PASS (2 tests, 26 s) |
| eval-plays 20-game command as documented | `pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 --baseline plan-play-v1 --candidate split-play-v1` | PASS (exit 0; output pasted into docs section 9.5; `gate: not evaluated (partial run) [bid: tree-bid-v3]`) |
| typecheck, lint | `pnpm typecheck && pnpm lint` | PASS (prettier also checks the docs) |
| `pnpm test` | `pnpm test` | PASS (186 files passed, 1 skipped; 2741 tests passed, 4 skipped) |
| `pnpm test:sim` | `pnpm test:sim` | PASS (5 files, 10,005 tests) |
| Python tests | `cd ml/bid-model && uv run pytest -q` | PASS (126 passed) |
| ruff check / format --check / ty check, full package | `uv run ruff check; uv run ruff format --check; uv run ty check` | WAIVED (D-013): 22 ruff errors, 1 file to format, 1 ty diagnostic, unchanged from the HEAD baseline, all in `q_model.py` / `cli.py` |
| Same checks on files added by this work | `uv run ruff check <8 play files> && ruff format --check ... && ty check ...` (`play_features.py`, `play_extract.py`, `play_model.py`, `play_export.py`, four `test_play_*.py`) | PASS (all clean) |

## What was written (organised by reader need)
- `docs/card-play-model.md`: seated composite updated in the intro, 1.1 (six play-part names), 5; limits pointer in 7; troubleshooting pointer in 8; new section 9 (what and why two models, data recipe, features/rows/models, pipeline commands incl. `--smoke`, evaluation, results, outcome and limits, troubleshooting).
- `docs/development.md`: GENERATOR_VERSION 4 (505, 19.2, 19.4), `--record all|bids|plays`, new 19.13 (`plays` mode), 12.1 registry/module rows, 12.9 flags, 22.4/22.6 pointers, new section 23 (layout, commands, smoke recipe and `PLAY_MODEL_E2E=1`, tests, 10,000,000-byte cap, invariants, gates incl. the waiver explanation).
- `docs/architecture.md`: layout lines, new paragraph (six policy names, models, 10 MB cap, not seated). `docs/bid-model.md`: cross-references, `needs 2/4` error text, size-cap line without spec/decision ids.

## DECISIONS coverage (D-025 was never used)
- D-001 documented in development.md 19.13 (step index). D-002 internal. D-003 documented in development.md 19.13 (expected count, strict schema). D-004 documented in development.md 19.2/19.4.
- D-005 internal (test copy rule; the 10 % rate is documented in card-play-model.md 9.2). D-006 internal (test pins; six names documented). D-007 documented in card-play-model.md 9.2 (2 workers, concurrent).
- D-008 documented in card-play-model.md 9.3 (feature groups). D-009 documented in card-play-model.md 9.3 (voids and unseen rebuilt). D-010 internal (tie conventions). D-011 internal.
- D-012 documented in card-play-model.md 9.8 (generator 4 / `needs 2/4`) and bid-model.md 6. D-013 documented in development.md 23.7.
- D-014 documented in development.md 23.2 (parity seed). D-015 documented in card-play-model.md 9.4 and 9.8. D-016 documented in card-play-model.md 9.4 (one Parquet per run and shard, `--workers`). D-017 internal.
- D-018 documented in card-play-model.md 9.4 (`--smoke`, `--run-id`). D-019 internal (size estimate; the 1,500,000 limit is documented). D-020 documented in card-play-model.md 9.4 (joblib files, report). D-021 documented in card-play-model.md 9.4 (`--datasets`, `--run-id`). D-022 documented in card-play-model.md 9.4 and 9.8. D-023 documented in development.md 23.1 (fixtures; schemas internal). D-024 internal (envelope, test hooks).
- D-026, D-027 documented in card-play-model.md 9.4 and development.md 23.3/23.4. D-028 internal (governance allow-list). D-029 documented in card-play-model.md 9.2 and 9.7 (as a data caveat). D-030 documented (six names: card-play-model.md 9.1, architecture.md). D-031 documented in development.md 23.5, architecture.md, bid-model.md.
- D-032 internal (parser location; the 6-player p95 itself is documented). D-033, D-034 documented in card-play-model.md 9.5. D-035 documented in card-play-model.md 9.7.

## Deviations and notes
- No new decision (DECISIONS.md unchanged). D-030 text says "two new names"; relative to the pre-spec list the diff is three appended names (explore, split, single), which is what VC-2021 asks and what the tests list.
- Docs mention `plan-play-v2` (registered, not seated) in the policy-name lists because the registry has it; its own evaluation is not documented here (outside this spec).
- Docs say nothing about where the gate evidence file lives (standalone rule); a test reads it.
- Full-package ruff/format/ty WAIVED per D-013, not PASS.
- No background process left running; scratch under the session scratchpad.
