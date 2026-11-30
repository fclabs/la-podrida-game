# Iteration 10: Evaluate, register `tree-bid-v1`, seat it in new games

Commit: see the orchestrator report. Message: `Phase 15 (10/11): register tree-bid-v1 and seat it in new argentina-fidepo games`.

STATUS: COMPLETE. FR-1561 passed, so the model was committed and registered.

## Evaluation (FR-1561, VC-1561)

Command: `pnpm eval-bids --model .data/models/v1/bid-tree-v1.json` (defaults: 3-6 players, 5,000 games, seed prefix `eval-bids`); 48 min 10 s, one process; log `.data/logs/eval-bids-10.log`. Model sha256 3070e080... and fixture 9321b275... verified before copying.

| Players | random made-bid / pts | baseline-v1-tobid made-bid / pts | tree-bid-v1 made-bid / pts | tree - baseline-v1-tobid (paired, 95% CI) |
|---|---|---|---|---|
| 3 | 14.2% / 157.2 | 31.4% / 217.7 | 42.5% / 256.5 | +11.1 pp [+10.9, +11.2] |
| 4 | 16.6% / 93.7 | 46.5% / 174.2 | 54.7% / 196.3 | +8.2 pp [+8.0, +8.3] |
| 5 | 19.5% / 64.9 | 54.2% / 137.9 | 63.4% / 157.1 | +9.1 pp [+9.0, +9.3] |
| 6 | 22.1% / 50.9 | 58.3% / 112.5 | 70.0% / 132.3 | +11.6 pp [+11.5, +11.8] |

FR-1561: PASS (every difference positive, lower CI end > 0). FR-1562 (Should): PASS (5p +9.1 pp >= +2.0). A 100-game 6p pre-run (+11.9 pp) agreed.

## Criteria

| Criterion | Command | Result |
|---|---|---|
| VC-1550 real pair | `src/players/models/bid-tree-v1.json` + `tests/fixtures/bid-tree-predictions.json` appended to `MODEL_FIXTURE_PAIRS`; `pnpm test` | PASS |
| VC-1554 committed file loads, broken variants throw | `tests/unit/players/bid-tree-model.test.ts` (now also parses the real model in the pair test) | PASS |
| VC-1556 1,000 games x 3..6 players, tree seats, real model | `tests/unit/players/tree-bid-v1.test.ts` (one test per count, 300 s timeout; 64 s / 51 s / 39 s / 32 s) | PASS: game-over, `checkInvariants` and ledger clean |
| VC-1507 | same file + `registry.test.ts`: `STRATEGY_NAMES` four names, `getStrategy('random')` is `randomStrategy`; spec-04 suite in `pnpm test` | PASS |
| VC-1555 | `tests/unit/service/seat-strategy.test.ts`: every preset (argentina-fidepo -> `tree-bid-v1`, spain-ludoteka, gamerules, mexico-bazas -> `random`); default preset; stored `random` game plays to game-over | PASS; spec 07 change: only the seat strategy assertion in `create.test.ts` VC-705 (`random` -> `tree-bid-v1`) |
| VC-1557 / NFR-1503 | `BID_MODEL_BENCH=1 pnpm vitest run tests/unit/players/tree-bid-v1.test.ts ...` on a quiet machine | PASS: mean bid time 0.00177 ms (100,000 recorded 5p views, limit 0.2); model 286,904 B (limit 614,400); 1,000 5p games random 36,559 ms vs tree 37,264 ms = 1.019x (limit 1.3) |
| VC-1566 | `tests/unit/governance/bid-model-governance.test.ts` (6 tests); `cd ml/bid-model && uv run ruff check && uv run ruff format --check && uv run ty check && uv run pytest` (44 passed); golden pins (BR-1501) in `pnpm test` | PASS |
| e2e | `BID_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline` | PASS (1 test) |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (153 files passed, 2 skipped; 2,422 tests passed, 33 skipped) |
| Sim | `pnpm test:sim` | PASS (5 files, 3,605 tests) |

## Files

Added: `src/players/models/bid-tree-v1.json`, `tests/fixtures/bid-tree-predictions.json`, `tests/unit/players/tree-bid-v1.test.ts`, `tests/unit/service/seat-strategy.test.ts`, `tests/unit/governance/bid-model-governance.test.ts`, this record.
Changed: `src/players/registry.ts` (imports the JSON, registers `tree-bid-v1`), `src/service/game-service.ts` (seat strategy by `presetId`), `.prettierignore` (model JSON and the real fixture), `tests/unit/players/registry.test.ts`, `tests/unit/players/bid-tree-model.test.ts` (pair list), `tests/unit/service/create.test.ts` (one assertion), `CONTEXT.md`, `DECISIONS.md` (D-019, D-020).

## Deviations

- Governance `.data` grep refined and `src/config.ts` allowed (D-019). Benchmark is a gated test, not a script (D-020).
- The plan said `.prettierignore` gets `src/players/models/*.json`; the real fixture `tests/fixtures/bid-tree-predictions.json` was added too (same reason as the smoke pair, D-014).
- Two stray concurrent vitest runs overlapped during the first attempt; the benchmark numbers above come from a later run alone on the machine (load about 1.4).

## Gotchas

- The eval is single-threaded: 48 min for the defaults; Iteration 11's "final verification" should not rerun it unless needed.
- `pnpm eval-bids` without `--model` now works (default path exists).
- `app/` bundles the model through the registry JSON import (286 KB).

## For the next iteration (Iteration 11, docs and final verification)

- Numbers for the docs: the table above; benchmark 0.00177 ms/bid, ratio 1.019, model 286,904 B; model metrics in the JSON (`metrics`, test MSE tree 1.0249 vs est_baseline 3.2867 vs group_mean 1.8024, ratio 0.569).
- Final verification must run the benchmark with `BID_MODEL_BENCH=1` and the e2e with `BID_MODEL_E2E=1`.
- `pnpm simulate` is unchanged (random only). Seat rule: `presetId === 'argentina-fidepo'` -> `tree-bid-v1` else `random`.
