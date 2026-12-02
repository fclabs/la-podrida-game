# Iteration 4: `eval-plays` pair, ablations and the effective sample size

Commit: "Spec 19: eval-plays policy pair, ablations and ESS"; SHA in the final report (`git log`).

## Criteria
- VC-1910 PASS: `pnpm vitest run tests/unit/scripts/eval-plays.test.ts` (tiny games): `--baseline plan-play-v1 --candidate plan-play-v1 --players 3 --games 2` prints both made-bid rates, points diff with interval, decision ms; diffs are `+0.0 [+0.0, +0.0]` (interval contains 0); verdict unit tests cover `gate: not met (FR-1906; failing: …)` and `gate: met (FR-1906)`; `--players 4` gives `gate: not evaluated (partial run) [bid: tree-bid-v3]`. Note: a full four-count gate with equal pair is covered by the verdict function test (criterion is the same code path), not by a 4-count CLI run (too slow).
- VC-1912 PASS: `pnpm vitest run tests/unit/players/plan-play-v2.test.ts`: `weights: false` rng stack spy shows 0 non-sample calls and exactly the rng consumption of K `tracker.sample` calls, no ess; `rules: 'to-bid'` ess equals a manual pipeline with `logWeight(..., chooseToBidCard rule)` and differs from the v2 ess on some decisions; `rules: 'to-bid', weights: false` chooses the same moves as `plan-play-v1` on 40 decisions (proves to-bid in rollouts); `getPlayPolicy` rejects `plan-play-v2-rules|-weights|:rules`. CLI: `--ablate rules` prints `gate: not evaluated (ablation)` then `ess: <x.x>`; `--ablate weights` prints `ess: n/a` (eval-plays.test.ts).
- VC-1913 (CLI part) PASS: eval-plays.test.ts: `--baseline nope`, `--candidate plan-play-v3`, `--ablate both`, `--ablate rules --candidate plan-play-v1`, `--ablate rules` print the exact message, exit 1, empty stdout. Default-args output equals pre-change output: the old script from `git show HEAD:scripts/eval-plays.ts` and the new one with `--players 3 --games 4 --seed-prefix s` printed identical text after masking the timing column (`diff` IDENTICAL, 12 lines); the existing eval-plays tests pass unchanged (only additions).
- `pnpm vitest run tests/unit/scripts/eval-plays.test.ts tests/unit/players/plan-play-v2.test.ts tests/unit/players/plan-play-v2-golden.test.ts tests/unit/players/weights.test.ts tests/unit/players/registry.test.ts` PASS (5 files, 66 tests; golden and weights.test.ts unchanged).
- `pnpm typecheck` PASS; `pnpm lint` PASS; `pnpm test` PASS (171 files passed, 2 skipped; 2669 tests passed).
- Artifacts PASS: this record, CONTEXT.md (rewritten), DECISIONS.md (D-006, D-007).

## Files
Changed: `scripts/eval-plays.ts`, `src/players/policies/plan-play-v2.ts`, `src/players/tracking/weights.ts` (optional `rule` param, approved amendment), `tests/unit/scripts/eval-plays.test.ts` (additions), `tests/unit/players/plan-play-v2.test.ts` (additions), `CONTEXT.md`, `DECISIONS.md`. Added: this record. No deletions.

## Deviations
- `weights.ts` touched (approved amendment; defaults bit-identical).
- `plan-play-v2` in `eval-plays` is always built through `createPlanPlayV2Policy` (to collect ESS), not fetched from the registry; a test pins that the default options give the registered policy's moves.
- `ess:` is printed for every `plan-play-v2` candidate run (also the gate run), after the gate line (D-006).
- `--ablate` is a free string validated by hand (so `both` gets the spec message, not the generic parse error).
- Ablated cell header gets a trailing `  ablate: <rules|weights>`; composite labels are unchanged.

## Gotchas
- The `rules: 'to-bid', weights: false` == `plan-play-v1` test needs `ROLLOUT_WORK_V2 === ROLLOUT_WORK` (asserted); revisit it in Iteration 5 if the constant changes.
- The gate's last output line is `ess: …`, not the gate line; anything that parses the gate output should look for the `gate:` line.
- `onEss` is not called for single-move or null-history decisions (no weighting happens there).

## For the next iteration
- Hands-off interfaces and exact commands are in CONTEXT.md (grammar, gate texts, options, ESS, commands with prefixes `eval-plays` / `tune-plays` / `ablate-plays`).
- Iteration 5's optimized rollout must keep the seat rule injectable (`makeRolloutStraight(rule)` shape) so the `rules` ablation works; compare it with `rolloutReference` for the default rule. The suggested bench command in the plan (`--seed-prefix tune-plays --baseline plan-play-v1 --candidate plan-play-v2`) now works.
