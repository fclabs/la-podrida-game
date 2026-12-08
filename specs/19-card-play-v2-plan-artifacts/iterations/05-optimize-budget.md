# Iteration 5: optimized rollout, budget measurement and `ROLLOUT_WORK_V2`

Commit: "Spec 19: optimized rollout and ROLLOUT_WORK_V2"; SHA in the final report (`git log`). Base: a45451d.

## Criteria
- VC-1909 PASS: `pnpm vitest run tests/unit/players/plan-play-v2.test.ts`: `makeRolloutFast('v2')` candidate means `toEqual` `rolloutReference` on 2,000 seeded mid-hand states (both presets, 3..6 players, 3 deals each); `makeRolloutFast('to-bid')` equals `makeRolloutStraight(toBidRule)` on 600 states; `makeWeigher` (v2 and `'to-bid'`) is `toBe` (bit-identical) to `logWeightGeneric` on 600 states x 4 deals. The file runs in ~10-20 s.
- VC-1908 PASS: same file: table test over L 1..17, R 1..120 (now also `ROLLOUT_WORK_V2 === 600` and `K_v2 >= K_v1` in every cell); `evaluation/cost.md` lists no `K_v2 < K_v1` cell (none exist).
- VC-1914 / VC-1918 (NFR-1902) PASS: `evaluation/cost.md`: `tree-bid-v1` 59.1/59.2/59.0 s, `tree-bid-v1+plan-play-v2` 336.1/336.4/336.2 s, median ratio **5.69** <= 6.0 (`plan-play-v1` once: 322.2 s, 5.45).
- VC-1920 (NFR-1901) PASS: `evaluation/bench-decision-ms.txt` (`pnpm eval-plays --preset argentina-fidepo --players 6 --games 1000 --seed-prefix tune-plays --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2`): v2 decision time p50/p95 = 0.48 / 1.32 ms <= 5 ms.
- `pnpm typecheck` PASS; `pnpm lint` PASS; `pnpm test` PASS (171 files, 2674 tests passed, 2 files skipped; run before the final one-word `export` of `toBidRule`, then re-run `pnpm vitest run tests/unit/players tests/unit/scripts`: 26 files, 302 passed).
- `git diff` of `plan-play.ts`, `to-bid.ts`, `tests/fixtures/**`, the v1 golden test: empty. The v2 golden fixture is unchanged and still passes (the optimization is bit-identical, so no re-record).
- Artifacts PASS: this record, CONTEXT.md (rewritten), DECISIONS.md (D-008, D-009), `evaluation/cost.md`, `evaluation/bench-decision-ms.txt`.

## Files
Changed: `src/players/policies/plan-play-v2.ts` (`makeRolloutFast`, `rolloutV2Fast` used by the policy; `makeWeigher` in the pool; `toBidRule` exported), `src/players/policies/rollout-v2.ts` (appended `FastTables`, `buildFastTables`, `fastIndexOf`, `FastChooser`; `chooseRolloutV2Card` untouched), `src/players/tracking/weights.ts` (`makeWeigher`, `logWeightGeneric`; `logWeight` delegates), `src/players/tracking/index.ts` (export `makeWeigher`), `tests/unit/players/plan-play-v2.test.ts`, `CONTEXT.md`, `DECISIONS.md`. Added: `evaluation/cost.md`, `evaluation/bench-decision-ms.txt`, this record. No deletions.

## Deviations
- `ROLLOUT_WORK_V2`, `EPS`, `POOL_FACTOR` kept at their provisional values: no larger work value fits the 6.0 limit and no tuning was needed, so the golden was not re-recorded.
- `rollout-v2.ts` was extended (the plan allowed it only "if a faster equivalent entry is needed"); the exported `chooseRolloutV2Card`/`isMaster` behavior is unchanged. `makeWeigher` is a new export of the tracking barrel.
- `logWeight` with the default rule now routes through the fast weigher; a custom rule function still uses `logWeightGeneric`.
- Only 600 was measured (700 would be ~6.1 by the spec 17 slope); the first optimized version measured 6.49 and was improved before the final runs.

## Gotchas
- Time is dominated by the tracker's sampling (4K proposals per decision), not by the rollout; `sample.ts`/`rng.ts` were out of scope.
- A closure created in the per-call legal-card function cost several percent (transpiler `__name` wrapper): keep hot helpers as methods.
- `PlayKnowledge.rules` lacks `mustBeatLedSuit`, so the fast loop calls `knowledge.legalPlays` for a follower with both beating and non-beating led-suit cards (D-009).
- A background shell chain started with `nohup` is not a task; kill it by PID, not `pkill`.
- FIRST STRENGTH LOOK (not the gate): at 6 players on prefix `tune-plays`, v2 vs v1 is -2.0 pts [-2.5, -1.6], made-bid -1.2 pp, ESS 10.0. v2 looks worse than v1.

## For the next iteration
- Constants frozen: `ROLLOUT_WORK_V2 = 600`, `EPS = 0.15`, `POOL_FACTOR = 4`. Evidence: `evaluation/cost.md`, `evaluation/bench-decision-ms.txt`.
- Gate command: `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2 --games 1000` (default prefix `eval-plays`, only for the gate). Expected wall time ~25-35 min (6p cell alone: 508 s measured); fits NFR-1903's 8 h with a wide margin. Run it in the background.
- Given the negative first look, consider running the `weights` and `rules` ablations (`--seed-prefix ablate-plays`) before or with the gate, and tell the operator the gate is likely to fail; do not seat `plan-play-v2` unless the gate is met (BR-1908).
