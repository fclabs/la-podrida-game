# Iteration 3: Data generator null-trump support

Commit: see `git log` (message "Phase 14: data generator records and validates no-trump hands").
Branch: `phase-14-default-ruleset-update`.

## Criteria results

- PASS VC-1471, VC-1472, VC-1473 (recorder level), FR-1460 row content, FR-1462:
  `pnpm vitest run --project node tests/unit/datagen` -> 13 files, 187 tests pass (new file
  `tests/unit/datagen/no-trump.test.ts`).
  - VC-1473: N = 3 and N = 4, synthetic no-trump rules; on max hands `hidden_stock_left` equals the
    deck cards in no seat's dealt hand (1 card for N = 3, empty for N = 4), `trump_card` null,
    `trump_in_dealer_hand` false; on other hands the trump card is excluded as before.
  - FR-1460: `buildTables` `hands` rows: exactly 3 max hands with `trump_card: null`,
    `trump_in_dealer_hand: false`; all other rows have a card string.
  - VC-1471: a CLI-generated old-preset run (no null trump) validates (exit 0, empty stderr);
    the same run with every `hands.trump_card` set to null (manifest hashes rewritten) also
    validates.
  - VC-1472: manifest edited to `generator_version: 1`, resume -> exit 1, stderr
    `generate-data: run "g" has a different generator_version`.
- DEFERRED VC-1470 (CLI-level, 5 default-preset games): needs the new default preset, Iteration 4.
- PASS `pnpm typecheck && pnpm lint && pnpm test` -> typecheck, lint pass; 126 files, 2127 tests pass.
- PASS artifacts written (CONTEXT.md says `GENERATOR_VERSION` is 2).

## Files

Added: `tests/unit/datagen/no-trump.test.ts`, this record.
Changed: `scripts/datagen/constants.ts` (`GENERATOR_VERSION = 2`), `scripts/datagen/cards.ts` (doc
comment only), `tests/unit/datagen/manifest.test.ts` (expects `generator_version` 2),
artifacts `CONTEXT.md`, `DECISIONS.md`. Deleted: none.

## Deviations

- `labels.ts`, `recorder.ts`, `schema.ts`, `validate.ts` needed no source change: Iteration 1's
  guards already implement I-8 (null trump -> null column, `trumpSuit: null` in validate,
  null trump adds nothing to the dealt set). This iteration proves them with tests.
- The null-trump `validate` test nulls `trump_card` of an old-preset run rather than recording a
  real no-trump dataset (the shipped preset cannot produce one yet; datagen `validate` replays with
  `getPreset`, so synthetic-rules datasets cannot be validated through the CLI).

## Gotchas

- `runAiLoop` default `maxMoves` is still 1000: a 3-player 35-hand game (1074 moves) needs
  `maxMoves: 5000`; Iteration 4 raises the default to 1200.
- `validate` rebuilds the rules via `getPreset(game.preset)`, so a dataset must come from a shipped
  preset; edit rows (`rewriteTable` pattern) to get null trumps before Iteration 4.
- The datagen suite takes ~30 s (CLI child processes).

## For the next iteration

- Iteration 4 switches the preset: `GENERATOR_VERSION` is `2`. Run VC-1470:
  `OUT=$(mktemp -d); pnpm generate-data run --run-id t --games 5 --shard-size 5 --workers 1
  --out $OUT` (3 players default), check every `hands` row with `cards_dealt` 17 has
  `trump_card: null`/`trump_in_dealer_hand: false` and the others a card string, then
  `pnpm generate-data validate --run-id t --out $OUT` exits 0. Add it as a test.
- Datagen tests that use `getPreset('argentina-fidepo')` (recorder, labels, validate) may need
  new expectations after the preset change (e.g. the VC-1211/1212 hidden-column test, which
  pushes `trump_card as string`: now null on max hands).
- Helper for a no-trump game: `noTrumpRules()` and `playRecorded(n, seed)` in
  `tests/unit/datagen/no-trump.test.ts` (clone of `LEGACY_PRESETS['argentina-fidepo']` with
  `trump.noTrumpOnMaxHand`, free void play and the `1..max, max, max..1` sequence).
