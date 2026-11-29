# Spec 14 — Default ruleset update (`argentina-fidepo`: 1→max→1 hand sequence, free play when void, no-trump max hands)

Status: READY (review-spec, 3 passes: discovery, delta, readiness; ledger in `14-default-ruleset-update.review.md`)
Parents: `specs/01-domain-model-frozen.md` (rules, presets, schemas), `specs/02-engine-frozen.md` (dealing, legal plays, trick winner, `ENGINE_VERSION`), `specs/03-score-engine-frozen.md`, `specs/04-players-frozen.md` (`runAiLoop`), `specs/09-ui-frozen.md` (table, rules dialog), `specs/12-data-generation-frozen.md` (datagen rows). Frozen specs are never edited; this spec supersedes the stated behavior. Requirement numbers use the 14xx range; parent requirements are cited as "per spec NN FR-xxx".
Related, unmerged: `specs/13-ui-visual-redesign.md` (touches the same UI files; see Assumptions).

## 1. Purpose

The default preset `argentina-fidepo` follows the F.I.DE.PO. table: hands go down from the maximum to 5 cards, one 4-card hand per player, then back up; a player void in the led suit must trump; every hand has a trump. The owner wants a different house ruleset as the default: hands climb from 1 card to the maximum and come back down to 1 with exactly three maximum-size hands, a player void in the led suit may play any card (trumping is allowed but not required), and the maximum-size hands are played without trump. Today the domain model cannot express a no-trump hand and the engine ignores the `mustTrumpWhenVoid` flag (it always forces a trump), so the change needs a small, backward-compatible extension of the rule schema, the hand state and the engine, plus matching updates to the preset text, the Spanish rules dialog, the table and the data generator. Players of the default game benefit directly; stored games keep playing under the rules they were created with.

## 2. Scope

**In**

- New values for the `argentina-fidepo` preset: hand sequence, `play.mustTrumpWhenVoid = false`, no trump on maximum-size hands.
- Schema, type and engine support for: `play.mustTrumpWhenVoid` as a boolean honored by `legalPlays`; an optional `trump.noTrumpOnMaxHand` flag; a hand with no trump (`trumpCard` and `trumpSuit` null) through dealing, legal plays, trick winner, events, results, table view and scoring.
- The default `maxMoves` of `runAiLoop`, raised so an all-AI 3-player default game (1074 moves) completes.
- Display changes: `PRESET_LABELS` description, the Spanish rules dialog, a `Sin triunfo` label on the table.
- Data generator: nullable `trump_card` in `hands` rows, null-safe `labels.ts`, `cards.ts` (`hiddenStockLeft`) and `recorder.ts`, handling of null trump in `validate`, a clear refusal by `validate` of datasets recorded by generator version 1, `GENERATOR_VERSION` bump.
- Test code that assumes the old plan or a non-null trump: `tests/sim/ledger.ts` (null trump on max hands) and the engine and score perf tests (`tests/unit/engine/perf.test.ts`, `tests/unit/score/perf.test.ts`, written around a 29-hand, 981-move game).
- Docs that state the old `argentina-fidepo` plan or move counts (`docs/design.md`, `docs/implementation.md`, `docs/development.md`).

**Out**

- Any change to `spain-ludoteka`, `gamerules` and `mexico-bazas`: their values, their plans, their behavior.
- Scoring values (`bonus-plus-tricks`: 10 + 1 per trick, 1 per missed trick), tie-break, dealer rotation, *mano*, bid values, the dealer restriction rule itself (it now also applies to the new 1-card hands, no exemption).
- Migrating or rewriting stored games, and changing `ENGINE_VERSION` (it stays `1`; see BR-1405).
- The preset id (`argentina-fidepo`) and display name (`Argentina (F.I.DE.PO.)`) stay as they are.
- `docs/game_rules.md` (it documents external sources, not this game's defaults) and `docs/__future__/*`.
- Choosing which hands are no-trump in the UI or per game, no-trump rules beyond "maximum-size hands of `argentina-fidepo`", and no-trump variants for other presets (the flag exists on the schema, but no other preset sets it).
- Regenerating or migrating datasets already produced by `pnpm generate-data`.

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Human player | Seat 0 of a game created with the default preset | Plays by the new rules; sees `Sin triunfo` on no-trump hands and the updated rules dialog |
| AI player | `random` strategy on other seats | Picks only from `legalMoves`; unchanged |
| Developer | Maintains the engine, runs `pnpm simulate`, `pnpm generate-data` | Uses the extended schema and the updated docs |

## 4. Functional requirements

Priorities: **M** Must · **S** Should.

### 4.1 Preset values and hand sequence

- **FR-1400 (M)** Given `getPreset('argentina-fidepo')`, when it is read, then it equals the literal in §7.1 (hand sequence `[range 1→'max', repeat 'max' ×1, range 'max'→1]`, `trump.noTrumpOnMaxHand: true`, `play.mustTrumpWhenVoid: false`, every other field as before this spec).
- **FR-1401 (M)** Given an `argentina-fidepo` game with N players (3 ≤ N ≤ 6) and `max = maxCardsPerPlayer(french-52, N)`, when the game is created, then `handPlan` is `1, 2, …, max, max, max, max−1, …, 1` with the lengths and totals in §7.2.
- **FR-1402 (M)** Given any N in 3..6, when `handPlan` is built, then exactly three hands have `max` cards, at hand indexes `max−1`, `max` and `max+1`.
- **FR-1403 (M)** Given `getPreset` for `spain-ludoteka`, `gamerules` or `mexico-bazas`, when read, then each equals its pre-change value exactly (same keys, same values, no `noTrumpOnMaxHand` key).

### 4.2 Free play when void in the led suit

- **FR-1410 (M)** Given a rule set with `play.mustTrumpWhenVoid = false`, a non-empty current trick and a seat holding no card of the led suit, when `legalPlays` runs, then every card in that seat's hand is legal, including every trump it holds.
- **FR-1411 (M)** Given a rule set with `play.mustTrumpWhenVoid = true` (all other presets), when `legalPlays` runs for a seat void in the led suit, then the result is exactly what spec 02 defines today (trumps only; overtrump rules; any card when the seat has no trump).
- **FR-1412 (M)** Given a seat that holds at least one card of the led suit, when `legalPlays` runs, then the result does not depend on `mustTrumpWhenVoid` (follow suit as today).

### 4.3 No-trump hands

- **FR-1420 (M)** Given a rule set with `trump.noTrumpOnMaxHand = true` and a hand whose `cardsPerPlayer` equals `maxCardsPerPlayer(deck, N)`, when the hand is dealt, then `hand.trumpCard` is `null`, `hand.trumpSuit` is `null`, `hand.trumpCardInDealerHand` is `false`, and the `hand-dealt` event has `trumpCard: null` and `trumpCardInDealerHand: false`.
- **FR-1421 (M)** Given the same rule set and a hand with fewer than `max` cards, when dealt, then the trump card is the next stock card or the dealer's last card, exactly as spec 02 defines.
- **FR-1422 (M)** Given a hand dealt with `noTrumpOnMaxHand` true or false, same `seed`, `handIndex` and N, when the deal is computed, then the dealer, the shuffle and every seat's cards are identical in both cases (only the trump differs).
- **FR-1423 (M)** Given a no-trump hand and a non-empty trick, when `legalPlays` runs, then a seat with led-suit cards gets exactly the follow-suit result of spec 02 (including `mustBeatLedSuit` handling, with "a trump on the table" never true), and a seat void in the led suit gets every card in its hand, whatever the value of `mustTrumpWhenVoid`.
- **FR-1424 (M)** Given a complete trick in a no-trump hand, when the winner is computed, then the winner is the seat that played the highest card of the led suit; a card of another suit never wins.
- **FR-1425 (M)** Given a no-trump hand in progress, when `applyMove` completes the hand, then the `hand-completed` event and the `completedHands` entry have `trumpSuit: null`.
- **FR-1426 (M)** Given a no-trump hand in progress, when `tableViewFor` and the player view are built for any seat or spectator, then `trumpCard` is `null` and `trumpCardInDealerHand` is `false`, and no other field reveals which cards are in the stock.
- **FR-1427 (M)** Given a `HandResult` with `trumpSuit: null`, when the score engine scores or evaluates the game, then the points equal those of the same bids and tricks with any trump suit (scoring never reads the trump).

### 4.4 Dealer restriction on 1-card hands

- **FR-1430 (M)** Given an `argentina-fidepo` 1-card hand where the first N−1 bidders' bids sum to `s`, when `legalBids` runs for the dealer, then the legal bids are `{0}` when `s = 0`, `{1}` when `s = 1` and `{0, 1}` when `s ≥ 2`.

### 4.5 Schemas and compatibility

- **FR-1440 (M)** Given `RuleSetSchema`, when parsing, then `play.mustTrumpWhenVoid` accepts `true` and `false`, and `trump` accepts `{ source }` and `{ source, noTrumpOnMaxHand: boolean }` (the field is optional; any other key is rejected).
- **FR-1441 (M)** Given `HandStateSchema`, `HandResultSchema` and the `hand-dealt` event schema, when parsing, then `trumpCard` / `trumpSuit` accept `null` as well as their previous values, and `trumpCard` is `null` if and only if `trumpSuit` is `null` in `HandStateSchema`.
- **FR-1442 (M)** Given a game state or event log valid before this spec (any preset, including the old `argentina-fidepo` rule set), when parsed with the new schemas, then it parses.
- **FR-1443 (M)** Given a game created before this spec with the old `argentina-fidepo` rules stored in its state, when `replayGame` runs on its commits, then every replayed state equals the stored one, with `ENGINE_VERSION` still `1`.
- **FR-1444 (M)** Given a game created after this spec with the new default rules, when `replayGame` runs on its commits, then every replayed state equals the stored one.
- **FR-1445 (M)** Given `runAiLoop` called without `maxMoves` on an all-AI 3-player `argentina-fidepo` game, when it runs, then it reaches `game-over` and reports `moves = 1074` without throwing `AiLoopLimitError`. The default of `maxMoves` is `1200`.

### 4.6 Display text and UI

- **FR-1450 (M)** Given `PRESET_LABELS['argentina-fidepo']`, when read, then `name` is `Argentina (F.I.DE.PO.)` and `description` is the English sentence in §7.5 (1–200 characters).
- **FR-1451 (M)** Given the rules dialog, when opened, then the section "Reparto y triunfo" and the section "Jugar" contain the Spanish items in §7.5 and none of the removed phrases listed there.
- **FR-1452 (M)** Given the table of a game with a hand in progress (a hand has been dealt and the phase is not `game-over`) whose trump card is `null`, when it renders, then the text `Sin triunfo` is shown where the trump card is shown for other hands, and no `Triunfo` card is drawn. Given a hand with a trump card, before the first deal, or at `game-over`, `Sin triunfo` is not rendered.

### 4.7 Data generator

- **FR-1460 (S)** Given a recorded hand with no trump, when `pnpm generate-data` writes its `hands` row, then `trump_card` is `null` and `trump_in_dealer_hand` is `false`; the `decisions` rows of that hand carry `trump_card: null` as already allowed.
- **FR-1461 (S)** Given a dataset whose `hands` rows contain `trump_card: null`, when `pnpm generate-data validate` runs, then it scores each such hand with a null trump suit and does not fail on them.
- **FR-1464 (S)** Given a dataset whose manifest has `generator_version` 1 (recorded before this spec, under the old `argentina-fidepo` rules), when `pnpm generate-data validate` runs, then it exits 1 with one stderr line that names `generator_version` and the run id and says the dataset was recorded by an older generator and cannot be validated; no other `validate` check runs. Rationale: `validate` rebuilds the rules from the current preset, so an old dataset would otherwise fail with a misleading hand-count error.
- **FR-1462 (S)** Given the data generator, when it starts a resume of a run whose manifest has `generator_version: 1`, then the parameter guard refuses it (the code's `GENERATOR_VERSION` is `2`). Rationale: a resumed run must not mix games played under the old and the new `argentina-fidepo` rules in one dataset; `SCHEMA_VERSION` stays unchanged because the row change only widens a column.
- **FR-1463 (S)** Given a no-trump hand, when the recorder writes `hidden_stock_left`, then it lists every deck card that is in no seat's dealt hand (nothing is excluded as the trump card, because none was revealed); for hands with a trump card it is unchanged (undealt cards minus the trump card).

### 4.8 Documentation

- **FR-1470 (S)** Given `docs/design.md`, `docs/implementation.md` and `docs/development.md`, when read after this spec, then they describe the new `argentina-fidepo` (sequence, void rule, no-trump max hands, hands per game 35/27/21/17, 1074 moves for 3 players) and none states the old figures (`29/22/17/14` hands, `29 hands`, `981 moves`, "bracket … four-card hands … 5-card hands").

## 5. Business rules

- **BR-1401 Rules are snapshotted per game.** A game keeps the `RuleSet` stored in its state; changing a preset never alters games already created. Rationale: replay (spec 02) rebuilds states from the stored rules. Exception: none.
- **BR-1402 Only `argentina-fidepo` changes behavior.** The other three presets keep every value; their games play and replay identically. Rationale: they are covered by tests and by possible stored games.
- **BR-1403 Schema changes are widenings only.** Every JSON value valid before this spec (rule sets, hand states, results, events) stays valid. Rationale: stored games must still parse and replay. Exception: none.
- **BR-1404 "Max hand".** A hand is a max hand when `cardsPerPlayer === maxCardsPerPlayer(deck, N)` for the game's player count, whichever segment of the sequence produced it. With N = 4 and `french-52` the max hand deals the whole deck; it has no trump card, so the "dealer's last card" rule does not apply to it.
- **BR-1405 `ENGINE_VERSION` stays `1`.** No deal or move outcome changes for any rule set valid before this spec (the new engine paths run only when `mustTrumpWhenVoid` is `false` or `noTrumpOnMaxHand` is `true`, which no pre-change rule set has). The golden fixture literals in `tests/unit/engine/golden.test.ts` are not edited; the fixture's rule set becomes a literal copy of the pre-change `argentina-fidepo` so the tripwire keeps guarding the old path.
- **BR-1407 The deal does not depend on the no-trump flag.** The stock cards of a no-trump hand are simply unused. Rationale: the same seed deals the same cards under both settings (FR-1422).
- **BR-1408 The preset stays one-of-four.** `PRESET_IDS`, `DEFAULT_PRESET_ID`, the `/api/presets` list order and the `DEFAULT_RULES_PRESET` values are unchanged.

## 6. Non-functional requirements

- **NFR-1401** A full 3-player `argentina-fidepo` game played by first legal move (35 hands, 1074 moves) takes < 250 ms median over 5 timed runs after a warm-up in CI (same bound and method as spec 02 NFR-203; baseline 45 ms measured locally for the 981-move game).
- **NFR-1402** `evaluate` on the final state of that 3-player game (35 hands) takes < 1 ms median over 101 calls after 10 warm-up calls (same bound and method as spec 03; baseline about 15 µs for 29 hands).
- **NFR-1403** The CI step "Simulation tests" (`pnpm test:sim`, 200 seeds, all 18 preset/player combinations) completes in < 10 minutes, and a local default run in < 5 minutes (existing budget; baseline about 46 s locally).
- **NFR-1404** The runtime `dependencies` of `package.json` are unchanged by this spec: `git diff main -- package.json` is empty (the list on `main` is `@noble/hashes, @vercel/blob, next, react, react-dom, zod`).

## 7. Data & interfaces

### 7.1 `argentina-fidepo` preset (replaces the spec 01 value)

```ts
{
  id: 'argentina-fidepo',
  deck: FRENCH_52,                                   // clone, as today
  players: { min: 3, max: 6 },
  handSequence: [
    { kind: 'range', from: 1, to: 'max' },
    { kind: 'repeat', cards: 'max', times: 1 },
    { kind: 'range', from: 'max', to: 1 },
  ],
  trump: { source: 'next-stock-card-or-dealer-last', noTrumpOnMaxHand: true },
  bidding: { dealerRestriction: true, dealerRestrictionExemptCardCounts: [] },
  play: {
    mustFollowSuit: true,
    mustTrumpWhenVoid: false,
    mustBeatLedSuit: false,
    beatNotRequiredAfterTrumped: false,   // unused
    mustOvertrump: false,
    whenCannotOvertrump: 'any-trump',     // unused
  },
  scoring: { kind: 'bonus-plus-tricks', bonus: 10, perTrick: 1, missedPerTrick: 1 },
  tieBreak: 'fewest-misses',
}
```

### 7.2 Hand plans and game length (`french-52`)

| Players | max | handPlan | Hands | Cards per player over the game | Moves (bids + plays) |
|---|---|---|---|---|---|
| 3 | 17 | 1→17, 17, 17→1 | 35 | 323 | 1074 |
| 4 | 13 | 1→13, 13, 13→1 | 27 | 195 | 888 |
| 5 | 10 | 1→10, 10, 10→1 | 21 | 120 | 705 |
| 6 | 8 | 1→8, 8, 8→1 | 17 | 80 | 582 |

`a→b` is the inclusive range. Moves = `N × hands + N × (sum of the plan)`. Tests list each plan as a full literal array.

### 7.3 Schema and type changes (all widenings, BR-1403)

| Where | Before | After |
|---|---|---|
| `RuleSetSchema.trump` | `{ source: 'next-stock-card-or-dealer-last' }` | `{ source: 'next-stock-card-or-dealer-last', noTrumpOnMaxHand?: boolean }` |
| `RuleSetSchema.play.mustTrumpWhenVoid` | `true` (literal) | `boolean` |
| `HandStateSchema.trumpCard` / `trumpSuit` | `Card` / known suit | `Card \| null` / known suit `\| null`, both null together |
| `HandResultSchema.trumpSuit` | known suit | known suit `\| null` |
| `hand-dealt` event `trumpCard` | `Card` | `Card \| null` |

`TableView.trumpCard` is already `Card | null` and keeps its type; it is `null` both when no hand is in progress and, now, during a no-trump hand. `trickWinner` and the score engine inputs accept a `null` trump suit. `src/config.ts` is unchanged.

### 7.4 Engine behavior summary

- `dealHand`: the shuffle and dealing are unchanged; when the hand is a max hand and `rules.trump.noTrumpOnMaxHand` is true, `trumpCard`/`trumpSuit` are `null` and `trumpCardInDealerHand` is `false`; otherwise as spec 02.
- `legalPlays`: for a seat void in the led suit, when `hand.trumpSuit` is `null` or `rules.play.mustTrumpWhenVoid` is `false`, return all cards; otherwise as spec 02. Follow-suit branch as spec 02 with `highestTrump = null` when no trump.
- `trickWinner`: with a `null` trump suit, highest card of the led suit wins.
- `runAiLoop` default `maxMoves`: `1200`.

### 7.5 Display text

- `PRESET_LABELS['argentina-fidepo'].description`: `French 52-card deck; hands go up from 1 card to the maximum, one more maximum hand, then back down to 1; maximum hands have no trump and a player void in the led suit may play any card.` (≤ 200 characters).
- Rules dialog, section "Reparto y triunfo", items 2 and 3 become:
  - `El repartidor da a cada jugador la cantidad de cartas de la mano. Esa cantidad cambia en cada mano: sube desde 1 hasta el máximo, se juega una mano más con el máximo, y luego baja de nuevo hasta 1. Así hay tres manos con el máximo de cartas.`
  - `Se da vuelta la siguiente carta del mazo: su palo es el triunfo. Si se repartió todo el mazo, el triunfo lo marca la última carta del repartidor. Las manos con el máximo de cartas se juegan sin triunfo.`
- Rules dialog, section "Jugar", items 3 and 4 become:
  - `Si no tenés del palo, podés jugar cualquier carta, incluso un triunfo (no es obligatorio fallar).`
  - `La baza la gana el triunfo más alto; si nadie jugó triunfo (o la mano es sin triunfo), la carta más alta del palo de salida. Quien gana la baza sale en la siguiente.`
- Removed phrases (must not appear anywhere in the dialog): `baja desde el máximo hasta 5`, `manos de 4 cartas`, `tenés que jugar un triunfo`.
- New copy key `noTrump: 'Sin triunfo'` in `app/_client/copy.ts`.

### 7.6 Data generator

`HandsRowSchema.trump_card` becomes `string | null`; `GENERATOR_VERSION` becomes `2`; `validate` passes `trumpSuit: null` to the score engine for rows with `trump_card: null`. `scripts/datagen/labels.ts` (reads `hand-dealt` trump), `scripts/datagen/cards.ts` (`hiddenStockLeft` takes `trumpCard: Card | null`) and `scripts/datagen/recorder.ts` handle a null trump without throwing. `SCHEMA_VERSION` is unchanged (the change only widens a column).

## 8. Verification criteria

**Preset and sequence**

- VC-1400: `getPreset('argentina-fidepo')` deep-equals the §7.1 literal; `RuleSetSchema.parse` round-trips it through JSON unchanged → equal.
- VC-1401: for N = 3, 4, 5, 6, `createGame` on the default preset gives a `handPlan` equal to the literal array of §7.2 (length 35, 27, 21, 17) → equal.
- VC-1402: for N = 3..6, the indexes of hands with `max` cards in `handPlan` → exactly `[max−1, max, max+1]`; the count of `max` entries → 3.
- VC-1403: `getPreset` of `spain-ludoteka`, `gamerules`, `mexico-bazas` deep-equals each pre-change literal (copied from the pre-change `presets.ts` into the test) and has no `noTrumpOnMaxHand` key → equal.

**Void rule**

- VC-1410: rules with `mustTrumpWhenVoid: false`, led suit `S`, trump `H`, seat holds `{2D, 9H, KC}` → `legalPlays` returns all three cards.
- VC-1411: same hand under `spain-ludoteka` and `mexico-bazas` (and the pre-change argentina literal) → `legalPlays` returns `[9H]` only.
- VC-1412: led suit `S`, seat holds `{2S, 9H, KC}` → `legalPlays` returns `[2S]` for both `mustTrumpWhenVoid` values.

**No-trump hands**

- VC-1420: default preset, N = 3, 4, 5, 6, a game advanced to each `max` hand (hand indexes `max−1`, `max`, `max+1`) → `hand.trumpCard === null`, `hand.trumpSuit === null`, `trumpCardInDealerHand === false`, and the `hand-dealt` event has `trumpCard: null`, for all three.
- VC-1421: same games, hands with fewer than `max` cards → `trumpCard` is not `null` and equals the shuffled card at index `N × cardsPerPlayer` (the next stock card; the deck is never fully dealt on a non-max hand of `french-52`).
- VC-1422: seed `s`, N = 4, hand index of a max hand: deal with `noTrumpOnMaxHand: true` and with it removed → the dealer and all four hands are identical, only `trumpCard` differs.
- VC-1423: no-trump hand, led `S`, seat holds `{AS, 3S, 7D}` with `mustBeatLedSuit` false → `[AS, 3S]`; with `mustBeatLedSuit: true` and a `KS` on the table → `[AS]`; seat void holding `{7D, 2H}` → both cards, under both `mustTrumpWhenVoid` values.
- VC-1424: no-trump hand, plays `5S (seat 0), KH (seat 1), 9S (seat 2)` → winner is seat 2; plays `5S, KH, 2D` → winner is seat 0.
- VC-1425: play a no-trump hand to its end → the `hand-completed` event and `completedHands.at(-1)` have `trumpSuit: null`.
- VC-1426: during a no-trump hand with N = 3 (stock card exists) and N = 4 (whole deck dealt), `tableViewFor` for each seat and for `null` → `trumpCard === null`, `trumpCardInDealerHand === false`; the serialized view contains no card that is in the stock; the no-leak oracle of the API tests passes on a full 4-seat game.
- VC-1427: `scoreHand` and `evaluate` on identical bids and tricks with `trumpSuit: null` and with `'S'` → identical points, made flags and ranking.

**Dealer restriction**

- VC-1430: default preset, N = 4, a 1-card hand, first three bids `0,0,0` → dealer's `legalMoves` is `[bid:0]`; bids `1,0,0` → `[bid:1]`; bids `1,1,0` → `[bid:0, bid:1]`.

**Compatibility**

- VC-1440: `RuleSetSchema` rejects `trump: { source, noTrumpOnMaxHand: 'yes' }`, `trump: { source, extra: true }` and `play.mustTrumpWhenVoid: 'no'`; accepts `noTrumpOnMaxHand: true`, `false` and absent, and `mustTrumpWhenVoid: true` / `false` → as stated.
- VC-1441: `HandStateSchema` rejects `trumpCard: null` with a non-null `trumpSuit` and the reverse; accepts both null; `HandResultSchema` and the `hand-dealt` event accept null trump → as stated.
- VC-1442: the pre-change fixtures (old `argentina-fidepo` state, a state per other preset, their event logs, the four stored-game fixtures used by the state and service tests) all parse with the new schemas → no failure.
- VC-1443: build a stored game with the pre-change argentina rule set literal (seed `golden-seed`, N = 4, played by first legal move, committed per move); `replayGame` → every state equals the stored one, and `ENGINE_VERSION === 1`.
- VC-1444: same with the new default rules and a game that passes through all three max hands → every replayed state equals the stored one.
- VC-1445: `runAiLoop` on a 3-player default game with `random` seats and no options → `state.phase === 'game-over'`, `moves === 1074`, no throw; with `maxMoves: 1000` → `AiLoopLimitError` (existing explicit-cap behavior is unchanged).
- VC-1446 (BR-1405): `tests/unit/engine/golden.test.ts` literals are byte-identical to before this spec, the file's rule set is the pre-change literal, and the test passes with `GOLDEN_ENGINE_VERSION === ENGINE_VERSION === 1`.
- VC-1447 (BR-1402, BR-1408): `PRESET_IDS`, `DEFAULT_PRESET_ID`, and the `/api/presets` id order are unchanged; the `/api/presets` entry for the three other presets is unchanged; the `argentina-fidepo` entry has the new description → as stated.
- VC-1448 (BR-1401): a stored game created with the old argentina rules, loaded through the service after the change → its `rules` still equal the old literal and it continues to accept moves per the old rules (a void seat holding a trump is offered only trumps).

**Simulation and invariants**

- VC-1450: for the default preset and every N in 3..6, 200 seeded all-AI games (`random`) reach `game-over`, `checkInvariants` returns no violation after every move, and the sim ledger (`tests/sim/ledger.ts`, which on a null trump skips the trump-card deck-membership check and requires `trumpCardInDealerHand === false`) reports no failure on max hands where `trumpCard` is `null` → all pass.

**Display**

- VC-1460: `PRESET_LABELS['argentina-fidepo'].name` is `Argentina (F.I.DE.PO.)` and `.description` equals the §7.5 sentence → equal.
- VC-1461: rendering the rules dialog contains the four new §7.5 items and none of the three removed phrases → as stated.
- VC-1462: rendering the table with a model that has a dealt hand and `trumpCard: null` shows `Sin triunfo` and no trump card; with a trump card shows `Triunfo` and no `Sin triunfo`; before any hand is dealt, and at `game-over` (dealt model, `trumpCard: null`, phase `game-over`), shows neither → as stated.

**Data generator**

- VC-1470: generate 5 games (default preset, 3 players, 1 shard) → every `hands` row for a hand with `cards_dealt` equal to `max` has `trump_card: null` and `trump_in_dealer_hand: false`, all other rows have a card string; `validate` exits 0.
- VC-1471: `validate` on a dataset recorded by the current generator whose `hands` rows contain `trump_card: null` → exits 0 with no stderr output.
- VC-1474 (FR-1464): generate a dataset, set its manifest `generator_version` to `1` (a literal edited in the test), run `validate` → exit code 1, stderr has one line naming `generator_version` and the run id, and nothing else is checked or printed.
- VC-1472: resume of a run directory whose manifest (a literal edited in the test) has `generator_version: 1` → exits 1 with the existing parameter-guard line naming `generator_version`.
- VC-1473 (FR-1463): record a game on the default preset with N = 3 (one stock card on max hands) and N = 4 (whole deck dealt) → on a max hand, `hidden_stock_left` equals the deck cards in no seat's dealt hand (N = 3: the 1 undealt card; N = 4: empty); on a non-max hand it excludes the trump card as before.

**Docs**

- VC-1480: searching `docs/design.md`, `docs/implementation.md`, `docs/development.md` for `29/22/17/14`, `29 hands`, `981` and `four-card hands` → no match in any statement about `argentina-fidepo`; the three files state 35/27/21/17 hands and 1074 moves where they describe the default preset.

**Non-functional**

- VC-1490: the engine and score perf tests, updated to assert `handPlan` length 35, 1074 moves and 35 completed hands, run with their existing method on the 3-player default game → engine median < 250 ms, `evaluate` median < 1 ms (NFR-1401, NFR-1402).
- VC-1491: `pnpm test:sim` locally with 200 seeds → completes in < 5 minutes (NFR-1403).
- VC-1492: `git diff main -- package.json` → empty (NFR-1404).

## 9. Open questions

None.

## 10. Assumptions

- The display name `Argentina (F.I.DE.PO.)` stays although the rules no longer match the real F.I.DE.PO. table (decision: modify in place, same id and name). Renaming is a later, separate change.
- Hand-plan wording: "1 to max, max, max to 1 with 3 hands of max" is read as the sequence `1..max, max, max..1` (the owner chose "exactly 3 in total").
- "Void in led suit is not mandatory to play the trump" applies to every hand of the preset, not only to some, and still allows trumping voluntarily.
- No-trump hands turn no card up (decision: no card is turned and nothing is displayed but `Sin triunfo`).
- The dealer restriction applies to 1-card hands with no exemption (decision).
- Spec 13 (UI visual redesign, unmerged) also edits `app/_client/table.tsx` and `copy.ts`. This spec's UI change is limited to the `Sin triunfo` label and copy strings; whichever spec merges second adapts its trump area to render `Sin triunfo` when `trumpCard` is `null` on a dealt hand.
- Datasets produced before this spec were recorded under the old rules; `validate` refuses them with a clear message (FR-1464) and they are not comparable with new ones.
