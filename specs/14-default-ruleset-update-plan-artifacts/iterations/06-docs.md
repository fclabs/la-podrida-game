# Iteration 6: Documentation and final verification

Commit: see `git log` (message "Phase 14: document the new default ruleset and no-trump hands").
Branch: `phase-14-default-ruleset-update`.

## Criteria results

- PASS VC-1480: `grep -n "29/22/17/14\|29 hands\|981\|four-card hands" docs/design.md docs/implementation.md docs/development.md docs/architecture.md` -> no match. The three files state 35/27/21/17 hands and 1074 moves where they describe the default.
- PASS standalone docs: `grep -n "specs/14\|plan-artifacts\|iterations/" docs/*.md` -> no output.
- PASS commands quoted were run: `pnpm --silent simulate` (default) -> `hands/game: 35`, made-bid rate 14.0 %, 6.7 s; `pnpm --silent simulate --preset gamerules --players 4 --games 5 --seed t` (unchanged sample); `pnpm --silent generate-data run --run-id doc-check --games 20 --shard-size 10 --workers 1 --out <tmp>` then `validate` (exit 0): hands 700, decisions 21480, mean 1074.0, made-bid 14.9 %; 1,000-game runs for 19.9 (3p: 85.7 ms/game, 45.8 MB; 5p: 52.1 ms/game, 29.2 MB; simulate 66.3 / 39.3 ms/game).
- PASS VC-1491: `time pnpm test:sim` -> 3605 tests, 53.2 s total (< 5 min).
- PASS `pnpm typecheck && pnpm lint && pnpm test && pnpm test:sim`: test 128 files pass, 1 skipped, 2151 tests pass; sim 5 files, 3605 tests pass. `pnpm exec prettier --check` on the four docs passes (after `pnpm format`).
- PASS no out-of-scope change: `git diff --stat -- docs/game_rules.md docs/__future__ README.md` empty; README has no argentina statement.
- PASS artifacts: CONTEXT.md rewritten (shipped system), DECISIONS.md has no `D-?` placeholder.

## Files changed

- `docs/design.md`: rule type (`noTrumpOnMaxHand`, boolean `mustTrumpWhenVoid`), preset table (sequence, trump, void, dealer restriction), argentina sequence and hands per game (35/27/21/17), new "No-trump hands" paragraph, nullable trump in `HandState`/`HandResult`/events/view, legal-plays pseudocode and trick winner without trump, `maxMoves` 1200 and 1074 moves, default-rules decision text.
- `docs/implementation.md`: hand-count fixtures, dealing without trump, test bullets.
- `docs/development.md`: new section 10.9 (decisions as "X because Y"), 9.3/9.4 rules and nullable trump, 10.1-10.8 (trickWinner, view, `ENGINE_VERSION` reasoning, golden on legacy rules, helpers, new test file, null trump gotcha), 11.6 perf and helper, 12.4-12.8 (made-bid 14 %, sim time, ledger null trump, 1074 moves, `maxMoves` 1200), 16.9, 17.5/17.6 (`over`, `Sin triunfo`), 19.1-19.5/19.9/19.11 (rows, null `trump_card`, samples, `GENERATOR_VERSION` 2, re-measured figures).
- `docs/architecture.md`: testing table hand counts and new rule coverage.

## DECISIONS judgments

- D-001 (schema shape): reflected (development.md 9.3, 9.4, 10.9).
- D-002 (legacy presets module): reflected (10.7, 10.9).
- D-003 (minimal null handling, iteration-1 mechanics): reflected in outcome (10.8 gotcha on null trump with `mustTrumpWhenVoid: true`); the `!`-assertion test edits are explicitly internal.
- D-004 (engine helpers pinned to legacy, `newShippedGame`): reflected (10.7, 10.9).
- D-005 (smoke `conflict` step with a single legal move): reflected (10.9, "Effect on the deploy smoke test").
- D-006 (`DisplayModel.over`): reflected (17.5, 17.6).

## Measured numbers

- Made-bid rate, `argentina-fidepo`, 3 players: 14.0 % (100 games), 14.1 % (1,000 games); old doc said about 11 %.
- `pnpm test:sim`: 53.2 s. Engine perf median 53.9 ms, evaluate 17.7 us (from iteration 4, unchanged code).

## Deviations

- The 100,000-game datagen run in development.md 19.9 was not re-run (about 2 h); the doc says it predates the new sequence and gives the new per-1,000-game figures.
- `docs/architecture.md` was edited (it stated 29/22/17/14).

## Gotchas / unresolved

- Contradiction with the shipped code, not covered by the plan: spec 14 says datasets recorded before the change stay readable by `validate`, but `validate` rebuilds the rules with `getPreset`, so an old-default `argentina-fidepo` dataset fails the hand-count/replay checks. Documented truthfully in development.md 19.11; code not changed.
- `tests/unit/score/helpers.ts` `argentinaPlan` still builds the old bracketed plan (described as such in development.md 11.6).

## For the next iteration

- None. The orchestrator should run `verify-spec` next.
