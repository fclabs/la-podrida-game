# CONTEXT (spec 14, default ruleset update) - after Iteration 3

Branch: `phase-14-default-ruleset-update`. Plan: `specs/14-default-ruleset-update-plan.md`.

## Current state

- Iteration 1 done: schemas and types are widened for no-trump hands and free play when void.
- Iteration 2 done: the engine honors `rules.trump.noTrumpOnMaxHand` (in `dealHand`) and
  `rules.play.mustTrumpWhenVoid` (in `legalPlays`); proven with synthetic rule sets built from
  `LEGACY_PRESETS`. No shipped preset sets either yet.
- `src/domain/presets.ts` is UNCHANGED: all four presets still have their pre-spec values
  (`argentina-fidepo` is still 29/22/17/14 hands, `mustTrumpWhenVoid: true`, no `noTrumpOnMaxHand`).
- Iteration 3 done: the data generator records, validates and versions no-trump hands.
  `GENERATOR_VERSION` is now `2` (`scripts/datagen/constants.ts`); `SCHEMA_VERSION` stays `1`.
  `ENGINE_VERSION` is `1`.
- `maxMoves` default of `runAiLoop` is still its old value (Iteration 4 sets `1200`).
- Gate at end of Iteration 3: `pnpm typecheck`, `pnpm lint`, `pnpm test` all pass (see
  iterations/03-datagen-null-trump.md for counts). `pnpm test:sim` last run in Iteration 1 (3605 tests, ~46 s); engine paths for old rules
  are unchanged.

## File map (files touched or created in Iterations 1 to 3)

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
- `tests/unit/support/legacy-presets.ts` (new): `LEGACY_PRESETS`.
- `tests/unit/domain/no-trump-schemas.test.ts` (new): VC-1440, VC-1441, VC-1442.
- Existing tests edited only with `!` non-null assertions or widened expected types:
  `tests/api/no-leak.test.ts`, `tests/api/support/leak-oracle.ts`,
  `tests/sim/ledger.sim.test.ts`, `tests/unit/domain/types.test.ts` (expected types widened),
  `tests/unit/engine/{engine-apply,engine-create,golden,invariants,view}.test.ts`,
  `tests/unit/service/{player-view,secrets}.test.ts`. No expected value changed.

## Public interfaces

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
- Tests needing old rules use `LEGACY_PRESETS`, never `getPreset` after Iteration 4.
- Existing tests may only gain null guards (`!`) or widened types, never changed expected values.
- Stage by explicit path; never add `specs/13-ui-visual-redesign*.md`. One commit per iteration.

## Commands

- `pnpm typecheck && pnpm lint && pnpm test` (gate, ~1.5 min), `pnpm test:sim` (~46 s),
  `pnpm vitest run --project node tests/unit/domain`,
  `pnpm vitest run --project node tests/unit/datagen` (~30 s), `pnpm format` to fix prettier.
- Datagen CLI with a temp dir: `pnpm generate-data run --run-id t --games 5 --shard-size 5
  --out "$(mktemp -d)"` then `pnpm generate-data validate --run-id t --out <same dir>`.
- Node in the environment is v26 (repo wants 24); only a pnpm warning.

## Known gaps (planned)

- CLI-level VC-1470 (5 default-preset games, max-hand rows null) needs the new preset: Iteration 4.
- No-trump datagen tests use synthetic rules (`noTrumpRules()` in
  `tests/unit/datagen/no-trump.test.ts`); the `validate` null-trump test nulls `trump_card` of
  every `hands` row of an old-preset run (scoring never reads the trump).
- Preset values, `maxMoves`, labels, perf tests, golden rule set (Iteration 4); UI (5); docs (6).
