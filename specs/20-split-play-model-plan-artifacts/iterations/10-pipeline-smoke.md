# Iteration 10: end-to-end pipeline smoke

Commit: see `git log` (message "Add end-to-end smoke for the card-play training pipeline").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2027 pipeline legs: recipe exits 0, three model files exist | `scripts/smoke-play-pipeline.sh <scratchpad>/s1/w` (generate 3p/20 games `--record plays`, validate, play-extract, play-train --smoke, play-export --smoke, twice) | PASS (exit 0, 25.8 s; `play-{trump,notrump,single}-v1.json` 12,605 / 11,043 / 20,456 bytes) |
| VC-2027: TS parses models, plays a full 3-player argentina-fidepo game, every card legal | `PLAY_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline/play-model-smoke.test.ts` | PASS (2 tests, 25.9 s) |
| VC-2020 / NFR-2005 reproducibility | same script: `diff -r` features, trained, models; `cmp` both fixtures; sha256 printed, e.g. `play-trump-v1.json 26f443ec...7087`, `play-notrump-v1.json 6d5d09ff...3594`, `play-single-v1.json e2a66614...3c52`, identical in run-a and run-b | PASS (all byte-identical, `OMP_NUM_THREADS=1`) |
| typecheck, lint, full `pnpm test` | `pnpm typecheck && pnpm lint && pnpm test` | PASS (184 files passed, 1 skipped; 2709 tests passed, 4 skipped; 364 s; the first run had 1 failure, fixed by D-028) |
| Python | `cd ml/bid-model && uv run pytest -q` | PASS (126 passed, 156 s). No Python file touched, so ruff/format/ty on touched files is vacuous; `cli.py` unchanged |
| No shipped play model | `ls src/players/models \| grep play` | PASS (nothing; `play-*-v1.json` absent) |

## Files
Added: `scripts/smoke-play-pipeline.sh`, `tests/unit/pipeline/play-model-smoke.test.ts`, this record. Changed: `tests/unit/governance/bid-model-governance.test.ts` (D-028), `CONTEXT.md`, `DECISIONS.md` (D-026..D-028). Deleted: none. docs/ untouched.

## Deviations
- The `eval-plays --candidate split-play-v1` leg of VC-2027 moved to Iteration 13 (D-026, R-032).
- Fixed a pre-existing failure found by the first full `pnpm test` since Iteration 5: the governance scan flagged `.data/` in `scripts/make-play-feature-seed.ts` (D-028).
- Chain is a script plus an opt-in vitest (`PLAY_MODEL_E2E=1`), like `BID_MODEL_E2E`; an always-on test plays a full game with the committed synthetic models (about 0.2 s added to `pnpm test`).

## Gotchas
- The 20-game smoke trump model has test MSE above its state-only baseline: `play-train` prints a warning and `--smoke` export tolerates it.
- Generation runs once; the two legs share the dataset, so generation determinism is not checked here (not required).
- Script leaves its work dir when called without an argument; the vitest passes a temp dir and removes it.

## For the next iteration (11)
- Real training: `play-train --features <extract dir> --out <model dir> --run-id play1-3p .. play1-6p` after `play-extract --datasets /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets` (see CONTEXT sections 7, 10, 11). Run `scripts/smoke-play-pipeline.sh` first as a quick regression of the chain (about 26 s).
- Iteration 13 must cover the deferred eval-plays smoke (`gate: not evaluated (partial run) [bid: tree-bid-v3]` plus `trump hands` / `no-trump hands` lines, exit 0).
- Iteration 16 documents the smoke script and `PLAY_MODEL_E2E=1` in `docs/development.md`.
