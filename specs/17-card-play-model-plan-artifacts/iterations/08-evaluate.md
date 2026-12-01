# Iteration 8: tune, evaluate, freeze

Commit: see the final report. Message: `Spec 17 iteration 8: fix ROLLOUT_WORK, evaluation results, golden decisions`.

STATUS: COMPLETE. Gate (FR-1751): MET. Iteration 9 proceeds.

## Result files

- `evaluation/eval-plays-default.txt` (`pnpm eval-plays`, defaults, ROLLOUT_WORK = 600; wall time 3,018 s = 50 min)
- `evaluation/simulate-ratio.txt`
- `tests/fixtures/plan-play-golden.json`, test `tests/unit/players/plan-play-golden.test.ts` ("plan-play-v1 golden decisions (VC-1772)")

## Tuning (D-013)

Decision time was never the limit (p95 about 2 ms at 4000). NFR-1701 is: `simulate --players 5 --strategy tree-bid-v1+plan-play-v1` vs `tree-bid-v1`: 50 games: 4000 -> 58 s / 3.0 s (19x); 1000 -> 6.8x; 250 and 1 (K floor) -> 4.5x. 1000 games: 700 -> 340 s / 59 s = 5.76x. Chosen 600 -> 5.36x.

## Criteria

| Criterion | Command / evidence | Result |
|---|---|---|
| VC-1760 | `pnpm eval-plays`: plan-play-v1 p95 6p: argentina 1.13 ms, spain 0.79 ms (all cells 0.79-2.23 ms); run 50 min <= 4 h | PASS |
| VC-1761 | simulate 1000 games 5p: 59.8 s vs 320.8 s, ratio 5.36 <= 6; `git diff main -- package.json` (see below) | PASS |
| VC-1751 | `evaluation/eval-plays-default.txt`: `gate: met (FR-1751)` | PASS (met) |
| VC-1753 | `FR-1753 ... : met (+3.2 pp)` | PASS |
| VC-1772 | `pnpm test` runs `plan-play-golden.test.ts` (50 decisions, 2 tests) | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` (165 files, 2,583 tests passed); `pnpm test:sim` (5 files, 10,005 tests, 588 s) | PASS |

## Evaluation tables (1,000 games per cell; diff vs baseline composite, 95 % CI; ms = p50/p95)

argentina-fidepo (baseline tree-bid-v1+to-bid-v1 -> tree-bid-v1+plan-play-v1):

| Players | made-bid base -> plan | made-bid diff | points diff | decision ms |
|---|---|---|---|---|
| 3 | 42.5 -> 48.6 % | +6.1 pp [+5.7, +6.4] | +21.2 [+20.1, +22.3] | 0.46 / 2.23 |
| 4 | 54.8 -> 59.3 % | +4.5 pp [+4.2, +4.8] | +12.1 [+11.3, +13.0] | 0.47 / 1.75 |
| 5 | 63.5 -> 66.7 % | +3.2 pp [+2.9, +3.6] | +6.8 [+6.2, +7.5] | 0.46 / 1.35 |
| 6 | 69.9 -> 72.1 % | +2.2 pp [+2.0, +2.5] | +3.8 [+3.4, +4.3] | 0.47 / 1.13 |

spain-ludoteka (random+to-bid-v1 -> random+plan-play-v1; never blocks):

| Players | made-bid diff | points diff | decision ms |
|---|---|---|---|
| 3 | +1.9 pp [+1.6, +2.1] | +32.0 [+29.8, +34.3] | 0.38 / 1.17 |
| 4 | +1.2 pp [+1.0, +1.5] | +17.0 [+15.5, +18.5] | 0.39 / 1.08 |
| 5 | +1.2 pp [+1.0, +1.5] | +11.1 [+10.0, +12.1] | 0.00 / 1.00 |
| 6 | +1.4 pp [+1.2, +1.6] | +7.9 [+7.2, +8.6] | 0.00 / 0.79 |

Footer: `gate: met (FR-1751)`; `FR-1753 (5 players made-bid diff >= +1.5 pp): met (+3.2 pp)`.

## Golden file

`recordGolden(50)` (tests/unit/support/plan-play-golden.ts): `random+plan-play-v1` all-AI games of both presets, 3..6 players, mid-hand playing decisions with >= 2 legal moves, every 12th kept. Each entry: preset id, view, legal moves, trump suit, played tricks, 4 xoshiro words, expected move id. `knowledgeFor` rebuilds `PlayKnowledge` with the same engine wrappers as `buildKnowledge`; the generator asserts it agrees with the real knowledge. The file stores `rolloutWork` and the test checks it equals `ROLLOUT_WORK`.

## Files

Changed: `src/players/policies/plan-play.ts` (constant and its comment), `tests/unit/players/plan-play.test.ts` (two hard-coded numbers from 4000 to 600), `CONTEXT.md`, `DECISIONS.md` (D-013), this record. New: golden fixture, golden test, golden support, `evaluation/*`.

## Deviations

ROLLOUT_WORK went DOWN (4000 -> 600) instead of up, because of NFR-1701 (see D-013). The run took 50 min, not 2.5 h.

## Hands off

Final ROLLOUT_WORK 600; gate met; result files above; golden test name above.
