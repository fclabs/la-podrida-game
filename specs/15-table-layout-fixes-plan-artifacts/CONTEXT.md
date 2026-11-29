# CONTEXT — Spec 15 table layout fixes

## Current state
Shipped (six iterations done; iteration 6 fixed the layout clearances found by real-browser verification). Base commit before the work: `5269eeacfdaabc8267438c7fd4aa5151d24f021d` (BR-1504 diff base).
- Engine: every `card-played` event carries `leader` (seat winning the trick after that card, `trickWinner`); every table view carries `currentTrickLeader` (`null` with no plays).
- Persistence: stored commits never contain `leader`; create (201) and new-move (200) responses carry it; retry, race-winner, `?since`, 409 and GET events omit it; every view carries `currentTrickLeader`.
- UI: played cards sit in per-seat drop spots; the trump slot is vertically centred on the felt at every width, at 25 % of its width (>= 768 px) or at its left edge (phone); the leading card shows a two-tone ring and `Va ganando`, the others are dimmed (opacity 0.7).
- Docs: `docs/development.md` sections 10.2, 14.7, 14.12, 15.6, 15.11, 16.1, 16.7, 17.1, 17.5-17.10, 20; `docs/design.md` (event and view types); `docs/deployment.md` 2.6 (retry step ignores `leader`). Manual procedure for the verify stage: `docs/development.md` section 17.9, steps 15-19.
- Iteration 6 measured (production build, Chrome): no card/seat/trump overlap and no card/card overlap at 1280, 768 and 375 with 3, 4 and 6 seats; trump y 0.500 at every width and constant over a hand. 375 x 667 page height: 724 px (3-4 seats), 747 px (6 seats). Open for verify: re-run the same browser checks, VC-1521, VC-1522 (dimmed marks), 320 px is a known limit.

## File map
- `src/domain/types.ts`: `TableView.currentTrickLeader?: number | null`; `GameEvent` is `z.infer` of the schema.
- `src/domain/schemas.ts`: `card-played` strict object has `leader: nonNegativeInt.optional()`.
- `src/engine/engine.ts`: `card-played` pushed with `leader = trickWinner(hand.currentTrick.plays, hand.trumpSuit, next.rules.deck)`.
- `src/engine/view.ts`: `currentTrickLeader` = `null` with no plays / game over, else `trickWinner(...)`.
- `app/api/_lib/schemas.ts`: `PlayerViewSchema` has `currentTrickLeader: nonNegativeInt.nullable().optional()`.
- `src/state/game-state-manager.ts`: `withoutLeader(events)` (private) used by `serializeCommit`, so create and commit write stripped bytes; the byte-equality retry check uses the same bytes. `create()` and `commit()` return the parsed, un-stripped commit.
- `src/service/game-service.ts`: unchanged. `createGame` and `submitMove` use the returned commit's events (with `leader`); retry (`isSameRequest`), `#resolveRace`, `getUpdate ?since` and `#missedEvents` use stored events (no `leader`).
- `scripts/smoke.ts`: `retry` step compares bodies after `withoutLeader` on both (helper local to the script).
- `app/_client/trick-pile.tsx` (`TrickPile`): root `.pile` (`data-part="pile"`) holds the hidden `h3` `Baza actual` and one drop spot per play: `<span class=drop data-part="seat-drop" data-drop-seat={seat} data-slot={slot}>` containing exactly one `<span class=play data-part="pile-card" data-play-seat data-slot data-motion role="img" aria-label>` (the single wrapper Iteration 4 extends) with an inner `.face`. No empty-trick element.
- `app/_client/trick-pile.module.css`: `.pile` (band, height 2 cards + `--row-gap` + `--edge-top` + `--edge`; `--card-w/--card-h`, `--spot-gap` = 0.25 card width, `--row-gap` 10 px (12 px from 768), `--edge-top` 0 and `--edge` 0 (4 px and 6 px from 768: the top row's distance below the band top and the human's spot's distance above the band bottom)), `.title`, `.drop` (absolute, by `[data-slot]`), `.play`, `.face`, `.entering`, keyframes `pileEnter`.
- `app/_client/display.ts`: `DisplayModel.leader: number | null` (`event.leader ?? null` on `card-played`; `null` on `trick-won`, `hand-dealt`, `emptyTable`; `viewToDisplay` uses `view.currentTrickLeader ?? null`). `game-page.tsx` is unchanged: when the queue empties or `Saltar` is used the page shows `viewToDisplay(adopted view)`, so the view's leader wins (FR-1514).
- `app/_client/trick-pile.tsx`: prop `leader`; `.play` gets `data-leader="true"` (leader) or `data-dimmed="true"` (others, only when a leader among the plays is known); the leader play also contains `<span data-part="leader-tag" aria-hidden>` and its `aria-label` ends with `COPY.leaderAriaSuffix`. `.tag` (centred inside the card's box, card width, two lines), `.play[data-leader]` (two box-shadows) and `.play[data-dimmed]` in the CSS module.
- `app/globals.css`: `--leader` and `--leader-edge` in light, dark (system) and dark (forced) blocks.
- `app/_client/shape.ts`, `api-types.ts`: unchanged (top-level checks only; nested `leader`/`currentTrickLeader` pass).
- Tests: `tests/ui/leader-mark.test.tsx` (VC-1508..1513, 1522, 1523, 1525, 1526, 1529); `design-tokens.test.ts` TOKENS gained the two tokens.
- `app/_client/table.tsx` / `table.module.css`: `.center` (`data-part="center"`, `data-has-trump="true"` when the slot exists), `.trump` (`data-part="trump"`), `.pile` wrapper (`data-part="trick-pile"`).
- Tests changed: `trick-pile.test.tsx` (placeholder test replaced; VC-1501/1502/1503), `table.test.tsx` (drop-spot assertion; VC-1505/1507 describe), `motion.test.tsx` (`pile-empty` -> no `seat-drop`), `animation.test.tsx` (empty table has no `img`).
- Tests: `tests/unit/engine/trick-leader.test.ts`; `tests/unit/state/leader-strip.test.ts`; `tests/unit/service/legacy-log.test.ts` (VC-1518) with fixture `tests/unit/service/support/legacy-log-fixture.ts` (`buildLegacyLog`, `stripLeader`); `tests/api/leader-http.test.ts` (VC-1519, VC-1520, retry); helpers `storedEvents`/`storedUpdate` in `tests/unit/service/support/service-fixtures.ts`.

## Public interfaces
- Event: `{ type: 'card-played', seat, card, leader?: number }`; `leader` = seat winning the trick after that card (not the opener).
- View: `currentTrickLeader?: number | null`; engine always sets it (`null` with no plays).
- Response bodies (all `PlayerUpdate`: `{ version, events, view, legalMoves }`, strict; 201 wraps it as `{ gameId, seat, seatToken, update }`):
  - 201 `POST /api/games`: `update.events` card-played events HAVE `leader`; `update.view.currentTrickLeader` set.
  - 200 `POST .../moves` (new move): card-played events HAVE `leader`; view has `currentTrickLeader`.
  - 200 `GET /api/games/{id}`: `events: []`; view has `currentTrickLeader`.
  - 200 `GET ...?since=N`, 409 `update.events`, retry 200, race-winner 200: events come from storage and have NO `leader`; view still has `currentTrickLeader`.
- Stored events never carry `leader`; retry and race-winner 200s omit it (FR-1513, A-4). Status codes unchanged.
- Old logs (no `leader`) validate with `CommitSchema` and replay identically (`replayGame` uses moves).

- Copy: `COPY.leaderTag = 'Va ganando'`, `COPY.leaderAriaSuffix = ', va ganando'`. Display: `DisplayModel.leader`. CSS tokens: `--leader` (gold outer ring, 3:1 vs `--felt`), `--leader-edge` (dark inner line, 3:1 vs `--card-face`). Test hooks: `[data-part="pile-card"][data-leader="true"]`, `[data-dimmed="true"]`, `[data-part="leader-tag"]`.

## Conventions & invariants
- Leader mark: ring = `box-shadow` 2px `--leader-edge` + 5px `--leader` on `.play`; tag text `--card-black` on `--leader` bg, absolutely centred in `.play` (`top:50%; left:0; right:0`, counter-rotated, 9 px font, 10 px from 768) so its box lies inside the card's box; dimming opacity 0.7 (D-009). No animation on ring/tag. The UI never computes the leader; a leader seat not among the plays marks and dims nothing.
- Drop spots: CSS only, one per play (no empty spots), DOM identical at every width. Spot position by slot inside the band `.pile`: top row (`top-left`, `top`, `top-right` centred on 50%), `left`/`right` at the band's sides (`left:0`/`right:0`) vertically centred, top row at `top: var(--edge-top)`, `bottom` bottom-centre (`bottom: var(--edge)`, above the human's seat box). Neighbour gaps are >= 2x the reach of an 8 degree tilt (0.1 card height sideways, 0.06 card width vertically). Same on phone and desktop; the band sits between rivals and the human's seat.
- Entry direction: `.entering .face` animates from `--ex/--ey` set per `.play[data-slot]` (the slot comes from `seatSlots`); 350 ms, transform+opacity only; reduced motion handled by globals.
- Trump slot: `.trump` is `position:absolute` against `.felt` at every width (`.center` is never positioned): `top:50%` always. Phone: `left:12px` (felt padding), `translateY(-50%)`, `.center[data-has-trump]` keeps `padding-left:76px` for the band. From 768 px: `left:25%; translate(-50%,-50%)`. Phone clearance from seats (CSS only, DOM unchanged): `.seats > :nth-child(4 of :not([data-slot='bottom']))` gets `grid-column:2` (5-6 seats: row 2 of rivals starts in column 2, column 1 stays free); with up to 4 seats (`.felt:not(:has(.seats > :nth-child(5)))`) `.center[data-has-trump]` gets `padding-top:60px` so the felt centre moves below the single row of rivals (clears even the 120 px trump with `En mano del repartidor`). `Sin triunfo` label on a dealt no-trump hand keeps using the same `.trump` slot.
- Breakpoints: only `min-width: 768px` (tap-targets test); sizes are fluid with `clamp(48px, 4.5vw, 58px)`; felt side padding `clamp(16px, 3.2vw, 40px)` at >=768.
- One trick rule: `trickWinner` (BR-1502). The UI never computes the leader (BR-1501).
- `leader` is never stored (BR-1503), enforced only in `serializeCommit`.
- Tests comparing a retry/race/since result to a fresh response must go through `storedUpdate`/`storedEvents`.
- Stage files explicitly; no push/PR; no edits to `specs/*-frozen.md`.

## Commands
- `pnpm exec vitest run tests/unit/state tests/unit/service tests/api` (note: `pnpm vitest run` fails here; `pnpm test` takes over 2 minutes)
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:sim`
- BR-1504: `git diff --name-only 5269eea..HEAD -- src app/api`

## Known gaps
- Phone: drop spots sit in the centre band (mini seat layout), not in each rival's grid cell (spec A-1 says adjacent); phone card size 40x58. The felt grows in height on phones.
- Spot x-disjointness between `left`/`right` and `top-left`/`top-right` relies on band width; at 320 x 568 with 6 seats cards overlap (up to 893 px2), the tag area touches a card and the hand region overlays cards: known limit, not a gate.
- The tag hides the centre suit mark of the leading card (corners stay visible). Phone 3-4 seats: the felt is 60 px taller (page 724 px, was 667); 6 seats 747 px (was 743).
- A client that adopts a retry/race/since response sees events without `leader`; the UI must fall back to `view.currentTrickLeader` (Iteration 4, FR-1514).
- `PlayerViewSchema` is not exported; test via `PlayerUpdateResponseSchema`.
- Manual checks for verify: re-run the real-browser VC-1504, VC-1506, VC-1527 (procedure: `docs/development.md` section 17.9), VC-1521, VC-1522 (dimmed marks >= 3:1). Page heights are also in `docs/development.md` 17.10.
- Uses `:nth-child(n of S)` and `:has()` (Chrome 111/105, Safari 9/15.4, Firefox 113/121).
