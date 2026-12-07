# Iteration 9: train, export and register `tree-bid-v4`

Commit: see `git log` ("Spec 18: train, export and register tree-bid-v4"). Offline gate PASSED; no stop condition.

## Criteria
- VC-1809 PASS: `q4-train` gate (a) v4 test MSE 17.550501 < (b) v3 17.627016 on the same 1,048,130 test rows (`evaluation/offline-report.txt`).
- VC-1810 PASS: ten-row calibration table in `evaluation/offline-report.txt` (max gap 0.0071, all deciles <= 0.02; head-M log loss 0.537512).
- VC-1811 PASS: `q4-export` exited 0, "checked 10000 rows OK", max |walker - scikit-learn| 0 for both heads.
- VC-1812 PASS: `pnpm vitest run tests/unit/players/bid-q4.test.ts tests/unit/players/bid-q4-export-fixture.test.ts tests/unit/players/registry.test.ts`: real-model case matches the 200 fixture decisions; `play_policy` is `plan-play-v1`.
- VC-1816 PASS: variants A 17.574557, B 17.583716, C 17.550501; C equals (a).
- VC-1822 PASS: p95 0.41 ms (v3 0.17 ms) at 6 players, 8 cards, 9 legal bids (`evaluation/bench-bid-ms.txt`); model 1,828,919 B <= 2,000,000; `src/players/models/*.json` total 3,895,768 B <= 5,000,000; `pnpm simulate --players 5 --games 1000 --strategy tree-bid-v4+plan-play-v1` completed.
- NFR-1803 recorded: `evaluation/training-cost.md` (7 h 41 min train, 19.1 GB peak).
- `pnpm typecheck`, `pnpm lint` PASS; `pnpm test` PASS (177 files passed, 2728 tests, includes `frozen-models.test.ts`); simulate 1,000 games: made-bid 67.9 %, 392 s; Python `uv run pytest` 85 passed, ruff clean on touched files.

## Files
Added: `src/players/models/bid-q-v4.json`, `tests/fixtures/bid-q4-predictions.json`, `evaluation/offline-report.txt`, `evaluation/bench-bid-ms.txt`, `evaluation/training-cost.md`. Changed: `src/players/registry.ts` (registers `tree-bid-v4`), `registry.test.ts`, `to-bid-composition.test.ts`, `tree-bid-v1.test.ts` (pinned names), `bid-q4.test.ts` (real-model case), `ml/bid-model/src/bid_model/q4_model.py`, `ml/bid-model/tests/test_q4_extract.py`, artifacts. Seating unchanged.

## Deviations
- Extractor fix (operator-approved, D-007): `extract_q4` kept only `play_mode == 'to-bid'`, but the recorder writes null for `tree-bid-v3-explore`, so the first run kept 0 rows. It now keeps bid rows with null or `to-bid` play_mode (drops `natural`); 10,500,307 rows kept. Regression test added; recorder, `q_model.py` and datasets untouched.
- NFR-1801 used an equivalent run (temporary tsx script, not committed; `pnpm bench-moves` is an HTTP latency benchmark), described in `bench-bid-ms.txt`.
- Training took 7 h 41 min, over the 4 h NFR-1803 budget (not gated).

## Gotchas
- The joint grid found only 4 of 144 pairs under 2,000,000 B; selected T and M both (400 iterations, 31 leaves, lr 0.08), 1,828,919 B. Larger cells do not fit the size cap.
- The rows are off-policy for v3 (data played by v3-explore), so the MSE margin is small (17.55 vs 17.63); variant A (v3 recipe on new data) is 17.575, so most of the gain over v3 comes from the new data, a little from two heads, and the new features alone did not help (B > A).
- `pnpm bench-moves` cannot time bids; zsh uses `pipestatus`.

## For the next iteration
- Registered name `tree-bid-v4` (composite `tree-bid-v4+plan-play-v1`); model `src/players/models/bid-q-v4.json`, fixture `tests/fixtures/bid-q4-predictions.json`; `AIStrategy.playPolicy` is `plan-play-v1` on the plain strategy.
- Offline: test MSE v4 17.5505 vs v3 17.6270; log loss 0.5375; A/B/C 17.5746 / 17.5837 / 17.5505. Bench p95 0.41 ms. Offline gate passed.
- Gate command (Iteration 10): `pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1 --games 2000 | tee specs/18-bid-model-v4-plan-artifacts/evaluation/eval-bids-q-gate.txt`. Given the small offline margin, the gate may well be `not met`.
