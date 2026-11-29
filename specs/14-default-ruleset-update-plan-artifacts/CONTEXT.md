# CONTEXT (spec 14, default ruleset update) - after Iteration 5

Branch: `phase-14-default-ruleset-update`. Plan: `specs/14-default-ruleset-update-plan.md`.

## Current state

- Iterations 1 to 3 done: schemas widened, engine honors `trump.noTrumpOnMaxHand` (dealHand) and
  `play.mustTrumpWhenVoid` (legalPlays), data generator null-safe, `GENERATOR_VERSION` 2.
- Iteration 4 done: the NEW rules are the shipped default. `src/domain/presets.ts`
  `ARGENTINA_FIDEPO` is the spec 7.1 literal: `handSequence` `[range 1->'max', repeat 'max' x1,
  range 'max'->1]`, `trump: { source, noTrumpOnMaxHand: true }`, `play.mustTrumpWhenVoid: false`,
  everything else as before. The other three presets are untouched (equal to `LEGACY_PRESETS`).
- `PRESET_LABELS['argentina-fidepo'].description` (app/api/_lib/presets.ts) is the spec 7.5 sentence;
  name unchanged. `runAiLoop` default `maxMoves` is `1200` (src/service/ai-loop.ts).
- `ENGINE_VERSION` is `1`; `SCHEMA_VERSION` of datagen 1; `GENERATOR_VERSION` 2.
- Default plan table (french-52, 1->max, max, max->1; exactly 3 max hands at indexes max-1..max+1):
  N=3 max 17: 35 hands, 1074 moves; N=4 max 13: 27 hands, 888; N=5 max 10: 21 hands, 705;
  N=6 max 8: 17 hands, 582. Moves = N x hands + N x sum(plan).
- Iteration 5 done: UI. `app/_client/copy.ts` rules dialog has the spec 7.5 items (the three removed
  phrases are gone) and the new key `noTrump: 'Sin triunfo'`. `DisplayModel` has a new field
  `over: boolean` (true from `viewToDisplay` when `view.phase === 'game-over'`, or after a
  `game-over` event in `applyEvent`; false in `emptyTable`, `hand-dealt` leaves it untouched).
  `table.tsx` renders `Sin triunfo` in the `styles.trump` slot when `model.trumpCard === null &&
  model.dealt && !model.over`; the trump card block is unchanged.
- Still to do: docs (Iteration 6).
- Gate at end of Iteration 4: typecheck, lint, test (128 files, 2146 tests) pass; `pnpm test:sim`
  3605 tests pass in ~53 s. Perf medians: engine 53.9 ms (1074 moves), evaluate 17.7 us.

## File map (files touched or created in Iterations 1 to 4)

- `src/domain/schemas.ts`: widened `RuleSetSchema.trump`, `play.mustTrumpWhenVoid`,
  `HandStateSchema`, `HandResultSchema.trumpSuit`, `hand-dealt` event `trumpCard`.
- `src/engine/trick.ts`: `trickWinner(plays, trumpSuit: Suit | null, deck)`.
- `src/engine/play.ts`: `legalPlays`: after the follow-suit branch, a void seat gets
  `[...cards]` when `hand.trumpSuit === null || !rules.play.mustTrumpWhenVoid` (I-4); otherwise the
  old trump/overtrump code. A null trump is "no trump on the table" in the follow-suit branch.
- `src/engine/engine.ts`: `dealHand` sets `noTrump = rules.trump.noTrumpOnMaxHand === true &&
  cardsPerPlayer === maxCardsPerPlayer(rules.deck, seatCount)` (I-3); then `trumpCard`/`trumpSuit`
  null and `trumpCardInDealerHand` false; shuffle, dealer and deal unchanged. `handDealtEvent`
  copies a nullable `trumpCard`; the hand-completed result copies `hand.trumpSuit` (null flows).
- `src/engine/view.ts`: `tableViewFor`/player view copy a nullable `trumpCard`.
- `src/score/**`: unchanged (it never reads the trump; `HandResult.trumpSuit` type is now nullable).
- `tests/sim/ledger.ts`: null `trumpCard` skips the deck-membership check and requires
  `trumpCardInDealerHand === false`.
- `scripts/datagen/{cards,labels,schema,validate}.ts`: minimal null guards (see Public interfaces).
  `recorder.ts` needed no change (it already passes `hand.trumpCard` to the now-nullable
  `hiddenStockLeft`).
- Iteration 3: `scripts/datagen/constants.ts` (`GENERATOR_VERSION = 2`), `scripts/datagen/cards.ts`
  (doc comment only); `tests/unit/datagen/no-trump.test.ts` (new: versions, recorder/`buildTables`
  rows on max hands for N = 3 and 4, `validate` on a pre-spec and a null-trump dataset, resume
  guard with `generator_version: 1`); `tests/unit/datagen/manifest.test.ts` (expects 2).
  `labels.ts`, `recorder.ts`, `schema.ts`, `validate.ts` already had the I-8 null handling from
  Iteration 1 and needed no change.
- Iteration 4: `src/domain/presets.ts`, `app/api/_lib/presets.ts`, `src/service/ai-loop.ts`,
  `scripts/smoke.ts` (conflict step); new tests `tests/unit/domain/default-preset.test.ts`
  (VC-1400/1401/1403/1447/1460) and `tests/unit/service/default-ruleset.test.ts`
  (VC-1430/1443/1444/1448); VC-1445 in `tests/unit/service/ai-loop.test.ts`; VC-1470 in
  `tests/unit/datagen/no-trump.test.ts`; VC-1447 api entries in `tests/api/presets.test.ts`.
  Fixture options: `rules?` on `buildStoredChain` and `storeHandmadeGame`.
- `tests/unit/support/legacy-presets.ts` (new): `LEGACY_PRESETS`.
- `tests/unit/domain/no-trump-schemas.test.ts` (new): VC-1440, VC-1441, VC-1442.
- Existing tests edited only with `!` non-null assertions or widened expected types:
  `tests/api/no-leak.test.ts`, `tests/api/support/leak-oracle.ts`,
  `tests/sim/ledger.sim.test.ts`, `tests/unit/domain/types.test.ts` (expected types widened),
  `tests/unit/engine/{engine-apply,engine-create,golden,invariants,view}.test.ts`,
  `tests/unit/service/{player-view,secrets}.test.ts`. No expected value changed.

- Iteration 5: `app/_client/{copy,display}.ts`, `app/_client/table.tsx`; tests `tests/ui/table.test.tsx`
  (new describes: Sin triunfo VC-1462, Rules dialog VC-1461) and `tests/ui/display.test.ts` (game-over
  now expects `over: true`; viewToDisplay expects `over: false`).

## Public interfaces

- `DisplayModel.over: boolean` (app/_client/display.ts): game over marker (D-006). `COPY.noTrump`.
- `RuleSetSchema.trump`: `z.strictObject({ source: z.literal('next-stock-card-or-dealer-last'),
  noTrumpOnMaxHand: z.boolean().optional() })`.
- `RuleSetSchema.play.mustTrumpWhenVoid`: `z.boolean()`.
- `HandStateSchema`: `trumpCard: CardSchema.nullable()`, `trumpSuit: knownSuit.nullable()`, plus a
  `.refine` (both null or both set; issue path `['trumpSuit']`). Because of the refine,
  `HandStateSchema` is a ZodEffects-like schema; `GameStateSchema` still embeds it via `.nullable()`.
- `HandResultSchema.trumpSuit`: `knownSuit.nullable()`. `hand-dealt` event `trumpCard`:
  `CardSchema.nullable()`.
- Inferred types: `HandState.trumpCard: Card | null`, `trumpSuit: string | null`,
  `HandResult.trumpSuit: string | null`, `RuleSet.trump.noTrumpOnMaxHand?: boolean`,
  `RuleSet.play.mustTrumpWhenVoid: boolean`.
- `trickWinner(plays, trumpSuit: Suit | null, deck)`; `legalPlays(hand, seat, rules, deck)` unchanged
  signature.
- Datagen: `HandsRowSchema.trump_card: string | null`; `hiddenStockLeft(..., trumpCard: Card | null)`
  (null adds nothing to the dealt set); `labels.ts` deal map `trump: string | null`;
  `validate.ts` passes `trumpSuit: null` for a null `trump_card`.
- `tests/unit/engine/void-and-no-trump.test.ts` (new): VC-1410, 1411, 1412, 1420 to 1426 using a
  local `synthetic({ noTrump, freeVoid, newSequence })` builder over `LEGACY_PRESETS`.
  `tests/unit/score/no-trump.test.ts` (new): VC-1427.
- `LEGACY_PRESETS: Record<PresetId, RuleSet>` in `tests/unit/support/legacy-presets.ts`, verbatim
  copies of the pre-spec presets (not deep-frozen; clone before mutating).

## Conventions and invariants

- BR-1403: schema changes are widenings only; every pre-spec value still parses.
- Tests that need the OLD rules use `LEGACY_PRESETS` (tests/unit/support/legacy-presets.ts), never
  `getPreset('argentina-fidepo')`. `tests/unit/engine/helpers.ts`: `legacyRules(id)`, `newGame` and
  `rulesWith` are PINNED to legacy rules; `newShippedGame(id, players, seed)` uses `getPreset`.
- `tests/unit/engine/golden.test.ts` builds its game from `LEGACY_PRESETS['argentina-fidepo']`;
  its expected literals are untouched since Iteration 1 (tripwire, ENGINE_VERSION 1).
- Oracles that walk views/events (tests/api/support/leak-oracle.ts, service secrets/player-view
  tests) accept a null trump card; the oracle result has a `noTrump` flag.
- `scripts/smoke.ts` `conflict` step sends the same move twice when only one legal move exists
  (a 1-card hand dealer restriction can leave the human a single move).
- Stage by explicit path; never add `specs/13-ui-visual-redesign*.md`. One commit per iteration.

## Commands

- `pnpm typecheck && pnpm lint && pnpm test` (gate, ~1.5 min), `pnpm test:sim` (~53 s),
  `pnpm vitest run --project node tests/unit/domain`,
  `pnpm vitest run --project node tests/unit/datagen` (~30 s), `pnpm format` to fix prettier.
- Perf medians: `pnpm vitest run tests/unit/engine/perf.test.ts tests/unit/score/perf.test.ts
  --silent=false --reporter=verbose`.
- Datagen CLI with a temp dir: `OUT=$(mktemp -d); pnpm generate-data run --run-id t --games 5
  --shard-size 5 --workers 1 --out $OUT`, then `pnpm generate-data validate --run-id t --out $OUT`.
- Node in the environment is v26 (repo wants 24); only a pnpm warning.

## Known gaps (planned)

- Docs still state old figures (Iteration 6): docs/design.md, implementation.md, development.md.
- `package.json` runtime dependencies include `@vercel/blob` (from spec 11) besides the five of
  NFR-1404; unchanged by this spec.
- Datagen tests that call `runAiLoop` with synthetic rules still pass `maxMoves: 5000` (harmless).
