# Iteration 6: gate evaluation, evidence and conditional seating

Commit: "Spec 19: plan-play-v2 gate evaluation and seating" (artifacts only); SHA in the final report. Base: 6485dd7.

## Criteria
- VC-1910 PASS: `evaluation/eval-plays-gate.txt` (`pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2 --games 1000`, prefix `eval-plays`): all four counts with both made-bid rates, points-diff CI, decision times; final gate line `gate: not met (FR-1906; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]` (not partial).
- VC-1911 PASS (not-met branch): no change in `src`/tests; seating test still expects `tree-bid-v3+plan-play-v1`, `registry.test.ts` still lists `plan-play-v2` (`pnpm test` green).
- VC-1917 PASS: `evaluation/README.md` names `tune-plays`, `ablate-plays`, `eval-plays`.
- VC-1921 PASS: wall time 59m40s (<= 8 h); two 20-game 3-player runs (`pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2`, timing column removed with sed) identical, ESS 17.1 both; `git diff main -- package.json` empty.
- `pnpm typecheck` PASS; `pnpm lint` PASS; `pnpm test` PASS (171 files, 2674 passed, 2 files skipped); `pnpm test:sim` PASS (5 files, 10005 tests).
- Ablations (not a criterion): `ablate-rules.txt`, `ablate-weights.txt`, 1,000 games each, prefix `ablate-plays`; headlines in README.md.
- Artifacts PASS: this record, CONTEXT.md rewritten, DECISIONS.md: no new decision this iteration.

## Files
Added: `evaluation/eval-plays-gate.txt`, `ablate-rules.txt`, `ablate-weights.txt`, `README.md`, this record. Changed: `CONTEXT.md`. No `src`, test, fixture or package.json change.

## Deviations
- Ablations ran in parallel with each other and with typecheck/lint/test, after the gate (the gate ran alone), so their timing columns are not comparable to the gate's.
- Gate took 59m40s, longer than the 25-35 min estimate (the 3-6 player cells cost more than the extrapolation).

## Gotchas
- The gate file has the `ess:` line twice (`ess: 13.8`), same value (script output as is).
- The ablation `weights` variant is cheap (0.17 ms p50) and is roughly v1-strength or better at 3-4 players.

## For the next iteration
- Gate not met: STOP. Iteration 7 would document a negative result; do not run without operator confirmation.
- Evidence suggests weighting (EPS 0.15, POOL_FACTOR 4, ESS ~14 of 4K proposals) is what loses; rollout-v2 alone is >= v1 at 3-4 players. A `plan-play-v3` without (or with a re-tuned) weighting would be a new spec decision (BR-1905); the gate prefix `eval-plays` is spent for v2.
