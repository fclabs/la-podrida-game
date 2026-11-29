# CONTEXT (spec 14, default ruleset update) - shipped system

Branch: `phase-14-default-ruleset-update`. Plan: `specs/14-default-ruleset-update-plan.md`.
All seven iterations are done (7 = verify-spec fix: `validate` refuses generator_version 1); the next step is a second `verify-spec` (run by the orchestrator).

## Current state

- The default preset `argentina-fidepo` (src/domain/presets.ts `ARGENTINA_FIDEPO`) is: `handSequence`
  `[range 1->'max', repeat 'max' x1, range 'max'->1]`, `trump: { source, noTrumpOnMaxHand: true }`,
  `play.mustTrumpWhenVoid: false`, dealer restriction on with no exempt counts, scoring
  `bonus-plus-tricks`. The other three presets are unchanged and equal `LEGACY_PRESETS`.
- Plan table (french-52; exactly 3 max hands at indexes max-1..max+1):
  N=3 max 17: 35 hands, 1074 moves; N=4 max 13: 27, 888; N=5 max 10: 21, 705; N=6 max 8: 17, 582.
  Moves = N x hands + N x sum(plan).
- Engine: `dealHand` makes a hand no-trump when `rules.trump.noTrumpOnMaxHand === true` and
  `cardsPerPlayer === maxCardsPerPlayer(deck, N)`; `trumpCard`/`trumpSuit` null,
  `trumpCardInDealerHand` false; shuffle/dealer/cards unchanged. `legalPlays`: a void seat gets the
  whole hand when `hand.trumpSuit === null || !rules.play.mustTrumpWhenVoid`, else the old path.
  `trickWinner(plays, trumpSuit: Suit | null, deck)`.
- `validate` (scripts/datagen/validate.ts): right after `readManifest`, a manifest whose `generator_version`
  differs from `GENERATOR_VERSION` is refused with `ValidationError(1, ...)`: one stderr line
  `generate-data: validate: check 1 (manifest): run "<id>" was recorded by generator_version <n>, this code
  is 2; it cannot be validated`, exit 1, stdout empty, before any file/shard/replay check.
- Versions: `ENGINE_VERSION` 1 (no old rule set reaches the new paths), datagen `SCHEMA_VERSION` 1,
  `GENERATOR_VERSION` 2.
- `runAiLoop` default `maxMoves` is `1200` (src/service/ai-loop.ts).
- `PRESET_LABELS['argentina-fidepo']` (app/api/_lib/presets.ts): name unchanged, description is the
  spec 7.5 sentence.
- UI: Spanish rules dialog copy per spec 7.5 (`app/_client/copy.ts`), `COPY.noTrump = 'Sin triunfo'`,
  `DisplayModel.over` (display.ts), table shows `Sin triunfo` iff
  `trumpCard === null && dealt && !over` (D-006).
- Docs (Iteration 6): docs/design.md, implementation.md, development.md (new section 10.9 "No-trump
  hands and the void rule", plus figures in 9-12, 16-17, 19), architecture.md section 11 updated.
- Gate at the end: typecheck, lint pass; `pnpm test` 128 files, 2151 tests (30 skipped, 1 file
  skipped); `pnpm test:sim` 3605 tests in 53 s. Perf medians: engine 53.9 ms (1074 moves),
  evaluate 17.7 us. `pnpm simulate` (default, 100 games): made-bid rate 14.0 %.

## File map

- `src/domain/schemas.ts`: widened `RuleSetSchema.trump` (optional `noTrumpOnMaxHand`),
  `play.mustTrumpWhenVoid` boolean, `HandStateSchema` nullable trump pair (+ refine, issue path
  `['trumpSuit']`), `HandResultSchema.trumpSuit`, `hand-dealt` event `trumpCard` nullable.
- `src/engine/{engine,play,trick,view}.ts`: behavior above; view copies a nullable trump.
- `src/score/**`: unchanged (never reads the trump).
- `src/domain/presets.ts`, `app/api/_lib/presets.ts`, `src/service/ai-loop.ts`: new default values.
- `scripts/datagen/{cards,labels,schema,validate,constants}.ts`: null-safe trump,
  `HandsRowSchema.trump_card: string | null`, `hiddenStockLeft(..., trumpCard: Card | null)`,
  `validate` passes `trumpSuit: null` for a null `trump_card`, `GENERATOR_VERSION = 2`.
- `scripts/smoke.ts`: `conflict` step sends the same move twice when only one legal move exists (D-005).
- `app/_client/{copy,display}.ts`, `app/_client/table.tsx`: dialog copy, `over`, `Sin triunfo`.
- Tests added: `tests/unit/support/legacy-presets.ts` (`LEGACY_PRESETS`),
  `tests/unit/domain/{no-trump-schemas,default-preset}.test.ts`,
  `tests/unit/engine/void-and-no-trump.test.ts`, `tests/unit/score/no-trump.test.ts`,
  `tests/unit/datagen/no-trump.test.ts`, `tests/unit/service/default-ruleset.test.ts`; VC-1445 in
  `tests/unit/service/ai-loop.test.ts`; VC-1447 in `tests/api/presets.test.ts`; VC-1461/1462 in
  `tests/ui/table.test.tsx`.
- Existing tests edited (no expected old-rule value changed): engine helpers (D-004), `sequence`,
  perf tests, `presets`, `ai-loop`, service/no-leak oracles (null trump), datagen recorder, ui display.
- `tests/sim/ledger.ts`: null `trumpCard` skips the deck-membership check and requires
  `trumpCardInDealerHand === false`.

## Public interfaces

- `RuleSetSchema.trump`: `z.strictObject({ source: z.literal('next-stock-card-or-dealer-last'),
  noTrumpOnMaxHand: z.boolean().optional() })`; `play.mustTrumpWhenVoid`: `z.boolean()`.
- Inferred: `HandState.trumpCard: Card | null`, `trumpSuit: string | null`,
  `HandResult.trumpSuit: string | null`.
- `LEGACY_PRESETS: Record<PresetId, RuleSet>`: verbatim pre-spec presets, never edited, not frozen
  (clone before mutating).
- `tests/unit/engine/helpers.ts`: `legacyRules(id)`, `newGame`, `rulesWith` pinned to legacy;
  `newShippedGame(id, players, seed)` uses `getPreset`.
- `DisplayModel.over: boolean`; `COPY.noTrump`.

## Conventions and invariants

- BR-1403: schema changes are widenings only; every pre-spec value still parses.
- Tests needing the OLD rules use `LEGACY_PRESETS`, never `getPreset('argentina-fidepo')`.
  `tests/unit/engine/golden.test.ts` builds from `LEGACY_PRESETS`; its literals are untouched.
- Oracles that walk views/events accept a null trump card.
- Stage by explicit path; never add `specs/13-ui-visual-redesign*.md`. One commit per iteration.
- Docs stand alone: no reference to plans, spec build order, artifacts or SHAs.

## Commands

- Gate: `pnpm typecheck && pnpm lint && pnpm test && pnpm test:sim`; `pnpm format` fixes prettier
  (docs are prettier-checked).
- `pnpm --silent simulate` (default preset, 3 players, 100 games, ~7 s).
- Datagen with a temp dir: `OUT=$(mktemp -d); pnpm generate-data run --run-id t --games 5
  --shard-size 5 --workers 1 --out $OUT`, then `pnpm generate-data validate --run-id t --out $OUT`.
- Perf medians: `pnpm vitest run tests/unit/engine/perf.test.ts tests/unit/score/perf.test.ts
  --silent=false --reporter=verbose`.

## Known gaps

- Datasets recorded by generator version 1 (old default) are refused by `validate` and cannot be resumed or
  migrated; regenerate them (development.md section 19.11).
- `tests/unit/score/helpers.ts` `argentinaPlan` still builds the old bracketed plan (used only for
  hand-built score states; scoring never reads the plan).
- The 100,000-game datagen figures in development.md 19.9 were not re-measured (stated in the doc).
- `package.json` runtime dependencies include `@vercel/blob` (spec 11) besides the five of NFR-1404.
- Datagen tests that call `runAiLoop` with synthetic rules still pass `maxMoves: 5000` (harmless).
- Spec 13 (UI redesign, unmerged) must render `Sin triunfo` when `trumpCard` is null on a dealt,
  not-over model.
