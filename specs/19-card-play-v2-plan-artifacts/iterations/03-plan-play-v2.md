# Iteration 3: `plan-play-v2` policy (straightforward rollout) and registration

Commit: "Spec 19: plan-play-v2 policy with rollout-v2 and weighted samples"; SHA in the final report (`git log`).

## Criteria
- VC-1905/VC-1906 (policy part) PASS: `pnpm vitest run tests/unit/players/plan-play-v2.test.ts` (40 recorded decisions: hand sizes, voids unless `relaxed`, known trump card; spy rng: reads inside `tracking/sample.ts` plus exactly one other int from `tracking/weights.ts`; same seed same move; null history equals `to-bid-v1` with an rng that throws).
- VC-1907 PASS: same file (one mean per move in move order, K samples = `rolloutBudgetV2`, one legal move with a throwing rng, flat `points` makes the first move win).
- VC-1908 (formula) PASS: same file, table over L 1..17, R 1..120.
- Reference equality PASS (early VC-1909): `rolloutReference` equals `scoreCandidates` means exactly on the 40 recorded decisions.
- VC-1915 PASS: same file (returned move is one of `moves`, same keys; a full 3-player game's final state and events contain no `samples|weights|proposals|deals|pool|relaxed|ess` key).
- Full games PASS: `tree-bid-v3+plan-play-v2`, 2 seeded games each for 3, 4, 5, 6 players, every chosen move is in the legal moves and the game ends `game-over`.
- Golden PASS: `pnpm vitest run tests/unit/players/plan-play-v2-golden.test.ts` (50 decisions).
- VC-1913 (part) PASS: `plan-play-golden.test.ts` and the composition test pass; `git diff` of `plan-play.ts` is empty; `ROLLOUT_WORK = 600`. (to-bid-composition.test.ts changed one pin line: D-004.)
- `pnpm typecheck` PASS. `pnpm lint` PASS (after `prettier --write` on the fixture).
- Focused vitest command (25 files, 290 tests) PASS; `pnpm test` (171 files passed, 2 skipped; 2652 tests passed) PASS.
- Artifacts PASS: this record, CONTEXT.md, DECISIONS.md (D-004, D-005).

## Files
Added: `src/players/policies/plan-play-v2.ts`, `tests/unit/players/plan-play-v2.test.ts`, `tests/unit/players/plan-play-v2-golden.test.ts`, `tests/unit/support/reference-rollout.ts`, `tests/unit/support/plan-play-v2-golden.ts`, `tests/fixtures/plan-play-v2-golden.json`, this record. Changed: `src/players/registry.ts`, `tests/unit/players/registry.test.ts`, `tests/unit/players/plan-play.test.ts` (one pin line), `tests/unit/players/to-bid-composition.test.ts` (one pin line), `CONTEXT.md`, `DECISIONS.md`.

## Deviations
- The two `PLAY_POLICY_NAMES` pins in plan-play.test.ts and to-bid-composition.test.ts were updated (user-approved; D-004), although the plan listed the composition test as unchanged.
- The src rollout is `rolloutV2Straight` taking a context object; the oracle `rolloutReference` is exported from `tests/unit/support/reference-rollout.ts` (as the plan says) with the signature `(view, knowledge, deals, candidateCards)`.
- Full-game test uses 2 games per player count (as instructed, instead of the plan's 20).
- Extra: a fixture JSON `tests/fixtures/plan-play-v2-golden.json` (the v1 one lives there too).

## Gotchas
- The rollout needs `playedIds` built from `knowledge.playedTricks` plus `view.currentTrick`; the deciding seat's candidate is played directly (not through the rule), later plays of the deciding seat use `rollout-v2`.
- `resample` returns shared `Deal` references; the rollout copies hands, never mutates deals.
- Golden fixture stores `rolloutWorkV2`; regenerate after Iteration 5 sets the final constant (D-005).

## For the next iteration
Hands-off interface is in CONTEXT.md. Iteration 4 adds ablation options inside `scoreCandidatesWith` (pool/weights bypass; `rules` swaps the rule in rollout and `logWeight` — `logWeight` currently hard-wires `chooseRolloutV2Card`, so it needs a rule parameter without changing default results) and the `eval-plays` pair flags. Iteration 5 swaps `rolloutV2Straight` for an optimized `RolloutV2Fn` and checks it against `rolloutReference`.
