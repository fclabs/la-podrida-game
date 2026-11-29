# Iteration 4: Switch the preset, `maxMoves`, test fallout, simulation

Commit: see `git log` (message "Phase 14: new argentina-fidepo default (1→max→1, free void play, no-trump max hands)").
Branch: `phase-14-default-ruleset-update`.

## Criteria results

- PASS VC-1400, 1401, 1403, 1447 (presets), 1460: `pnpm vitest run tests/unit/domain tests/api/presets.test.ts` (new `tests/unit/domain/default-preset.test.ts`, VC-1447 test in `tests/api/presets.test.ts`).
- PASS VC-1430, 1443, 1444, 1448: new `tests/unit/service/default-ruleset.test.ts` (6 tests).
- PASS VC-1445: `tests/unit/service/ai-loop.test.ts` (1074 moves with no options; `maxMoves: 1000` throws `AiLoopLimitError`).
- PASS VC-1446: `git diff main -- tests/unit/engine/golden.test.ts` changes only imports, the rule-set source (`LEGACY_PRESETS` via `createGame`) and one `!` assertion (Iteration 1); no expected literal differs. `GOLDEN_ENGINE_VERSION === ENGINE_VERSION === 1`.
- PASS VC-1450: `pnpm test:sim` -> 5 files, 3605 tests pass, 53 s.
- PASS VC-1470: `OUT=$(mktemp -d); pnpm generate-data run --run-id t --games 5 --shard-size 5 --workers 1 --out $OUT` exit 0 (175 hands rows); 15 rows with `cards_dealt` 17 all `trump_card` null and `trump_in_dealer_hand` false, other 160 rows a string; `pnpm generate-data validate --run-id t --out $OUT` exit 0; dir deleted. Also a test: `tests/unit/datagen/no-trump.test.ts` "default preset through the CLI" (deletes its temp dir).
- PASS VC-1490: `pnpm vitest run tests/unit/engine/perf.test.ts tests/unit/score/perf.test.ts --silent=false --reporter=verbose`: engine "NFR-203: 1074 moves; runs 55.9, 56.0, 53.9, 53.5, 53.7 ms; median 53.9 ms" (< 250); score "NFR-303: median 17.7 µs over 101 calls" (< 1 ms). Both assert 35 hands / 1074 moves.
- PASS VC-1492: `git diff HEAD -- package.json` is empty; runtime dependencies unchanged (they include `@vercel/blob` from spec 11, in addition to the five of NFR-1404).
- PASS `pnpm typecheck && pnpm lint && pnpm test` -> 128 files pass, 1 skipped, 2146 tests pass.

## Files

Source changed: `src/domain/presets.ts` (new literal), `app/api/_lib/presets.ts` (description), `src/service/ai-loop.ts` (`maxMoves` 1200, doc comment), `scripts/smoke.ts` (D-005).
New tests: `tests/unit/domain/default-preset.test.ts`, `tests/unit/service/default-ruleset.test.ts`.
Artifacts: `CONTEXT.md`, `DECISIONS.md` (D-004, D-005), this record. Deleted: none.

## Existing tests/support edited, and why

- `tests/unit/engine/helpers.ts`: `legacyRules`, `newGame`/`rulesWith` pinned to `LEGACY_PRESETS`; new `newShippedGame` (D-004). Fixes engine-apply, engine-create (partly), invariants, play, view, bidding etc. without editing their literals.
- `tests/unit/engine/golden.test.ts`: rule-set source -> `LEGACY_PRESETS`; literals untouched.
- `tests/unit/engine/engine-create.test.ts`: `validInput` and the `state.rules` assertion use `legacyRules('argentina-fidepo')` (22-hand plan test is about old rules).
- `tests/unit/engine/sequence.test.ts`: the four argentina rows of the plan table replaced by the new 35/27/21/17 literal arrays (default-preset literal).
- `tests/unit/engine/perf.test.ts`, `tests/unit/score/perf.test.ts`: use `newShippedGame`; assert 35 hands, 1074 moves.
- `tests/unit/domain/presets.test.ts`: the argentina entry of the hand-written EXPECTED table is the new literal.
- `tests/unit/service/ai-loop.test.ts`: 981 -> 1074 moves; added VC-1445 cap test.
- `tests/unit/service/player-view.test.ts`, `tests/unit/service/secrets.test.ts`: null-safe trump; coverage test now expects a no-trump whole-deck hand (13 cards, trumpCard null) instead of a dealer-trump hand; hand-dealt event may carry no card.
- `tests/api/support/leak-oracle.ts`, `tests/api/no-leak.test.ts`: null trump accepted; result gets `noTrump`; argentina assertions now expect hands 12..14 = 13 cards, `noTrump > 0`, `fullDeal === 0`.
- `tests/unit/datagen/recorder.test.ts`: VC-1211/1212 hidden-column test skips the trump card for null trump and computes the stock length accordingly.
- `tests/unit/datagen/no-trump.test.ts`: the `validate` test now makes a pre-spec-shaped dataset by giving null rows a card string; new CLI test VC-1470.
- `tests/api/presets.test.ts`: added VC-1447 entries test.
- `tests/unit/service/support/{replay-fixtures,service-fixtures}.ts`: optional `rules` option.
- `scripts/smoke.ts` (source, fixes `tests/unit/scripts/smoke.test.ts` flakes): see D-005.

## Deviations

- `scripts/smoke.ts` was changed (not listed in the plan's Touches); needed for a stable `pnpm test`.
- VC-1471 "fixture dataset recorded before this spec" is simulated (null rows given a card) because the CLI can no longer produce an old-preset dataset.

## Gotchas

- Game ids for the store are 26 chars of base32 (a-z, 2-7).
- `console.log` of perf tests needs `--silent=false`.
- Smoke flake before the fix: human-dealer 1-card hands leave one legal bid.

## For the next iteration

- UI: `viewToDisplay`/event reducer need a game-over marker (I-6) and `Sin triunfo` when `model.dealt && !over && trumpCard === null`; copy items per spec 7.5. UI tests quoting the old rules dialog copy will fail until updated (none failed in Iteration 4: they are not run against dialog text yet, check `tests/ui`).
- The new default's hand 0 is a 1-card hand; any UI test that builds a game from the default preset sees that.
