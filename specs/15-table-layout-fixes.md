# Spec 15 — Table layout fixes (drop spots at the seats, trump at the left quarter, live trick leader)

Status: READY (review-spec, 4 passes: discovery, 2 delta, readiness; ledger in `15-table-layout-fixes.review.md`)
Parents: `specs/13-ui-visual-redesign-frozen.md` (table, trick pile, trump, motion), `specs/09-ui-frozen.md` (display model, rules authority), `specs/02-engine-frozen.md` (`trickWinner`, events, table view), `specs/07-game-service-frozen.md` and `specs/08-http-api-frozen.md` (events and view are returned unchanged to the client). Frozen specs are never edited; this spec supersedes the stated behavior. Requirement numbers use the 15xx range; parent requirements are cited as "per spec NN <name>".

## 1. Purpose

On the game table, every card played in a trick lands in one central pile, so the cards overlap and the earlier ones are hard to read; the trump card sits beside that pile and competes with it for the centre; and nothing tells the player which card is currently taking the trick. The owner wants each played card to stay in front of the seat that played it, so every card of the trick is visible; the trump card moved to the left quarter of the table, so the centre is free; and the card that is currently winning the trick marked so it is obvious who is winning. Because the UI may not decide rules, the server (which already knows the trick winner rule) exposes the current leader of the trick. The human player benefits.

## 2. Scope

**In**

- Per-seat drop spots on the felt: each card of the current trick is shown in front of the seat that played it (FR-1501–FR-1503).
- Trump card placement: vertically centred on the felt; at ≥ 768 px horizontally centred 25 % of the felt width from its left edge, below 768 px in the left part of the centre band without overlap (FR-1504).
- A visible mark on the card that currently leads the trick, from the first card until the trick is cleared (FR-1505–FR-1507).
- Server support for the mark: an optional `leader` on the `card-played` event (returned to the client, never stored) and a `currentTrickLeader` on the table view, both computed by the engine with its existing trick-winner rule (FR-1510–FR-1513).
- Display-model and copy updates, the new `--leader` colour token, and `docs/development.md` §17 (UI).

**Out**

- Any change to game rules, trick-winner rules, scoring, legal moves, event order or event delays (600 ms card, 1200 ms trick).
- A fly-to-winner animation, sound, drag-and-drop.
- Changing the `lastTrick` dialog (`Última baza`), the seat card, the hand, the bid bar, the score sheet, the theme or the fonts.
- Migrating stored games or rewriting stored events (old events stay valid; see BR-1503).
- Showing the leader on the `lastTrick` dialog (it already names `Ganó <name>`).
- A new spectator view (spectators receive the same `currentTrickLeader` field as every view, no special handling).

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Human player | Seat 0 of a game, plays through the browser | Sees drop spots, the trump position and the leader mark |
| AI player | Other seats | Unchanged; plays from `legalMoves` |
| Developer | Maintains `src/engine`, `src/domain`, `app/_client` | Uses the additive contract in §7 |

## 4. Functional Requirements

Priority: M = Must, S = Should.

**FR-1501 (M)** — Given a trick in progress, when the table renders `currentTrick`, then each play is shown in the drop spot of the seat that played it, and no two plays of the same trick share a spot (replaces spec 13 "central trick pile": cards are no longer stacked in the felt centre).

**FR-1502 (M)** — Given a seat's drop spot, when it is laid out, then at ≥ 768 px it sits on the felt between that seat's box and the felt centre (for the human, directly above the human's seat box); below 768 px, where the rival grid changes with the rival count, the spots sit in the centre band of the felt arranged by seat direction (top, sides, bottom) rather than attached to each seat's box; at every width a played card does not cover any seat's name, avatar, card-count stack or `tricksWon / bid` indicator at the viewports in NFR-1501.

**FR-1503 (M)** — Given the same trick at any width, when the DOM is compared across widths, then it is identical; only CSS differs (per spec 13 BR-1308). Each play keeps its current accessible name `COPY.playAria(name, card)` = `<player>: <card name>` (per spec 13), and the visually hidden heading `Baza actual` stays; an empty trick shows no card and no element with `role="img"` (the dashed placeholder of spec 13 is dropped, the heading stays).

**FR-1504 (M)** — Given a hand with a trump card, when the felt renders, then the trump card with its `Triunfo` label (and `En mano del repartidor` when `trumpCardInDealerHand`) is centred vertically on the felt (±2 % of the felt height) and: at ≥ 768 px its horizontal centre is at 25 % of the felt's width from the felt's left edge (±2 % of the felt width); below 768 px its horizontal centre is left of the felt's horizontal centre; at every width it overlaps no drop spot and no seat box (no-overlap wins below 768 px; replaces spec 13 "trump card beside the pile").

**FR-1505 (M)** — Given a current trick with at least one play and a known leader, when it renders, then the leading card shows a two-tone ring (an inner line in the `--leader-edge` token colour next to the card and an outer ring in the `--leader` token colour) and the text tag `Va ganando` attached to the card; no other card of the trick has the ring or the tag.

**FR-1506 (M)** — Given a current trick with a known leader, when the other cards render, then they are dimmed (opacity 0.7) so the leading card is distinguishable without colour alone; the leader mark is conveyed by the tag text, the ring and the dimming together.

**FR-1507 (M)** — Given the leading card, when its accessible name is read, then it is `<player>: <card name>, va ganando` (the `COPY.playAria` result plus the suffix `, va ganando`); non-leading plays keep the unchanged `<player>: <card name>`.

**FR-1508 (M)** — Given a new play changes who leads, when the `card-played` event is applied, then the mark moves to the new leader at that moment (ring and tag appear on the new leader, disappear from the old one) with no animation other than the entry of the new card.

**FR-1509 (M)** — Given `trick-won`, when the display model applies it, then the current trick is cleared and the leader mark with it, as the pile was cleared in spec 13; event delays are unchanged.

**FR-1510 (M)** — Given a `card-played` event produced by the engine, when it is emitted, then it carries `leader`: the seat that leads the current trick after that card, computed with the engine's existing `trickWinner` over the plays so far with the hand's trump suit and the game's deck.

**FR-1511 (M)** — Given a table view, when `currentTrick` has at least one play, then `currentTrickLeader` is the seat computed per FR-1510 over `currentTrick`; with no plays it is `null`.

**FR-1512 (M)** — Given a `card-played` event without `leader` (every event re-read from storage, including the events of games stored before this spec), when it is validated, replayed or displayed, then it is valid and plays as before, and the UI shows no leader mark for it (a missing leader means unknown). Commits are stored without `leader`: the stored `card-played` events never contain the key.

**FR-1513 (M)** — Given the HTTP responses of spec 08, when the request produced the events (`POST /api/games` 201 and `POST /api/games/{id}/moves` 200), then each `card-played` event in `events` carries `leader`; when events are re-read from storage (`GET /api/games/{id}?since=v`, or a 200 that returns an already-committed request: an idempotent retry or a race winner) they may omit it; every response that carries a view carries `currentTrickLeader` (also `GET /api/games/{id}`), with no other change to response shapes or status codes.

**FR-1514 (M)** — Given the display model adopts an update without animating it (page load, 409, recovery), when `view.currentTrickLeader` is set, then the mark shows on that seat's play; when it is absent or `null` while plays exist, then no mark shows. Also, when an animated update's event queue empties (or `Saltar` empties it), the shown leader becomes the adopted view's `currentTrickLeader` (absent means no mark), so events that carried no `leader` (a retried or race-winner 200) still end on the correct mark.

## 5. Business Rules

| ID | Rule | Rationale | Exceptions |
|---|---|---|---|
| BR-1501 | The UI never computes the leader: it renders `leader` from an event or `currentTrickLeader` from a view. | Server is the only rules authority (per spec 09; spec 13 BR-1302). | None |
| BR-1502 | `leader` and `currentTrickLeader` are derived by the engine's existing `trickWinner`; no second implementation of the trick rule is added. | One source of truth; no-trump hands and free void play already work there (per spec 14). | None |
| BR-1503 | `leader` is optional on events and is never stored (the persistence layer strips it before a commit is written); `currentTrickLeader` is optional on the view. | Old games keep loading (FR-1512); a rollback of this change cannot leave stored events that old strict schemas reject; the view field is optional only so a new client tolerates a not-yet-upgraded server during a deploy (views are never stored). | None |
| BR-1504 | This spec lifts spec 13 BR-1300 ("no file under `src/**` or `app/api/**` changes") only for the fields and files in §7; nothing else outside `app/` changes. | Needed by FR-1510/1511/1513. | None |
| BR-1505 | The leader mark never replaces or hides the `Turno` badge or the `highlightSeat` ring of the seat; it lives on the card. | Spec 13 motion and seat semantics stay. | None |
| BR-1506 | Every new Spanish text lives in `app/_client/copy.ts` (per spec 13 BR-1306). | Single copy source. | None |
| BR-1507 | Responsiveness is CSS media queries only (per spec 13 BR-1308); no new runtime dependency, no image file. | Existing constraints. | None |

## 6. Non-Functional Requirements

- **NFR-1501 Layout.** At 375 × 667, 768 × 1024 and 1280 × 800, in light and dark themes: no horizontal page scroll; at 1280 × 800 with 4 seats and 13 cards no vertical scroll (the limit of spec 13 still holds); the hand region stays reachable (sticky below 768 px as in spec 13); the trump card and every drop spot do not overlap (bounding boxes do not intersect).
- **NFR-1502 Contrast.** The `--leader` outer ring has contrast ≥ 3 : 1 against the felt and the `--leader-edge` inner line has contrast ≥ 3 : 1 against the card face in both themes (one colour cannot meet both in the light theme); the `Va ganando` tag text has contrast ≥ 4.5 : 1 against its background; the rank and suit marks of a dimmed card have contrast ≥ 3 : 1 against the dimmed card face.
- **NFR-1503 Motion.** The entry of a played card from its seat lasts ≤ 400 ms and changes only `transform` and `opacity` (per spec 13 FR-1360); with `prefers-reduced-motion: reduce` no movement or scaling occurs and the mark appears at once.
- **NFR-1504 Contract size.** The server addition is two optional fields (`leader` ≤ 1 per `card-played` event, `currentTrickLeader` 1 per view); all other event and view fields and every HTTP status code are unchanged.
- **NFR-1505 Regression.** `pnpm test` (including `tests/ui/**`) and the build stay green; no existing accessible name, role or test id of spec 13 changes except those named in FR-1503 and FR-1507.

## 7. Data & Interfaces

Touches:

- `src/domain/types.ts`, `src/domain/schemas.ts` (`GameEventSchema`, strict): `card-played` gains the optional `leader`.
- `src/engine/engine.ts`, `src/engine/view.ts`: the engine emits `leader` and the view carries `currentTrickLeader`, both from `trickWinner`.
- `app/api/_lib/schemas.ts` (`PlayerViewSchema`, strict): gains `currentTrickLeader`, `nonNegativeInt.nullable().optional()`; it reuses `GameEventSchema` for events.
- `src/state` and `src/service`: the commit written to storage drops `leader` from `card-played` events (BR-1503); the response to the request that produced the events (201, 200) carries it (FR-1513).
- `app/_client/display.ts`, `trick-pile.tsx`, `table.tsx`, `copy.ts`, `*.module.css`, `app/globals.css`, `docs/development.md` §17.

```ts
// GameEvent: 'card-played' gains an optional field (schema stays strict; field is optional)
{ type: 'card-played', seat: number, card: Card, leader?: number }   // seat leading after this card

// TableView gains one optional field
interface TableView { /* … */ currentTrickLeader?: number | null }    // seat leading the current trick; null with no plays

// app/_client/display.ts — DisplayModel gains
leader: number | null   // from event.leader ?? null on card-played; null on trick-won / hand-dealt;
                        // from view.currentTrickLeader ?? null when a view is adopted without animation
```

Glossary: `leader` / `currentTrickLeader` mean the seat that is **currently winning** the trick (`trickWinner` over the plays so far). They are not `GameState.currentTrick.leader` (the seat that opened the trick, per spec 02), which is unchanged. Both are seat numbers `0 … seats − 1`.

Compatibility: events without `leader` pass the schema (BR-1503, FR-1512). `ENGINE_VERSION` is unchanged (the trick rule and event order do not change; replay rebuilds state from moves and ignores stored events).

Design tokens (`app/globals.css`): new `--leader` (a saturated gold, outer ring) and `--leader-edge` (a dark inner line), defined for light and dark and chosen to meet NFR-1502; `--highlight` and its users (seat, game-over) are unchanged.

Copy additions (`app/_client/copy.ts`): `Va ganando` (tag) and the accessible-name suffix `, va ganando`.

## 8. Verification Criteria

Test tiers: `[unit]` and `[jsdom]` run in `pnpm test`; `[manual]` runs in a real browser at verify time and is recorded in the verify report (specs 09 and 13 exclude automated real-browser tests, and jsdom has no layout engine, so geometry, animation timing and rendered contrast are checked manually). Token contrast is `[unit]`: a test computes the ratios from the `--leader`, `--felt` and `--card-face` values in `app/globals.css`.

- **VC-1501** `[jsdom]`: With 3 plays in a 4-seat trick → exactly 3 plays render, each inside the drop spot of its own seat (`data-play-seat` equals the spot's seat), and none inside another seat's spot (FR-1501).
- **VC-1502** `[jsdom]`: With a full 6-seat trick (6 plays) → 6 distinct spots hold one play each (boundary: max seats) (FR-1501).
- **VC-1503** `[jsdom]`: With an empty trick → no card renders, no element with `role="img"` exists in the trick area, and the hidden heading `Baza actual` exists (FR-1503).
- **VC-1504** `[manual]`: At 375 × 667, 768 × 1024 and 1280 × 800, with the 6-seat worst case and a full trick → no played card's bounding box intersects any seat box or the trump card, and no horizontal page scroll (FR-1502, FR-1504, NFR-1501).
- **VC-1505** `[jsdom]`: The DOM of the same table state rendered at two widths is identical (FR-1503).
- **VC-1506** `[manual]`: With a trump card, at 1280 × 800 and 768 × 1024 → the trump card's centre x equals 25 % ± 2 % of the felt width from its left edge and its centre y equals the felt's vertical centre ± 2 %; at 375 × 667 with 3 and with 6 seats → its centre x is left of the felt's horizontal centre, its centre y within ± 2 % of the vertical centre, and it overlaps no seat box or drop spot (FR-1504).
- **VC-1507**: With `trumpCardInDealerHand` → the trump slot shows `Triunfo` and `En mano del repartidor` at the same position; with no trump (`trumpCard: null`) → no trump card and no empty gap element; the existing `Sin triunfo` label (per spec 14) stays at the trump position (FR-1504).
- **VC-1508** `[jsdom]`: With a trick of 3 plays and `currentTrickLeader = seat of play 2` → only play 2 has the ring and the `Va ganando` tag, plays 1 and 3 are dimmed to opacity 0.7 and carry neither, play 2's accessible name is `<player>: <card name>, va ganando` and plays 1 and 3 keep `<player>: <card name>` (FR-1505–FR-1507).
- **VC-1509** `[jsdom]`: With exactly one play → that play is the leader (ring and tag), nothing is dimmed (boundary: one card) (FR-1505, FR-1510).
- **VC-1510** `[jsdom]`: Applying two `card-played` events with `leader` = seat A then seat B → after the second, the ring and tag are on B's card only and no longer on A's (FR-1508).
- **VC-1511** `[jsdom]`: Applying `trick-won` → the current trick, the ring and the tag are all gone and `lastTrick` is set as before (FR-1509); the event delays still equal 600 / 1200 ms.
- **VC-1512** `[jsdom]`: A `card-played` event without `leader` → the card renders with no ring, no tag and no dimming of the others (FR-1512, FR-1514).
- **VC-1513** `[jsdom]`: Adopting an update (load, 409, recovery) with `currentTrickLeader = s` and plays present → the mark shows on seat `s`'s play; with `currentTrickLeader` absent or `null` and plays present → no mark (FR-1514).
- **VC-1514** `[unit]`: Engine, trump hand: lead `7♥` (seat 0), then `K♥` (seat 1), then a trump `2♠` (seat 2) → the three `card-played` events carry `leader` 0, 1, 2 and the view after each play has `currentTrickLeader` 0, 1, 2 (FR-1510, FR-1511).
- **VC-1515** `[unit]`: Engine, no-trump hand (per spec 14): lead `7♥`, then `A♠` (off-suit, seat 1), then `9♥` (seat 2) → `leader` 0, 0, 2 (off-suit cards never lead without trump) (FR-1510).
- **VC-1516** `[unit]`: Property test over random legal tricks (trump and no-trump hands, 2–6 seats, both decks) → for every prefix of a trick, the emitted `leader` equals `trickWinner(prefix, trumpSuit, deck)` (BR-1502).
- **VC-1517** `[unit]`: `view.currentTrickLeader` is `null` (the JSON value `null`, not absent) with an empty `currentTrick`, including right after `trick-won` and at `hand-dealt` (FR-1511).
- **VC-1518** `[unit]`: The stored event log of a game created before this spec (fixture without `leader`) passes schema validation and replays to the same state as before (FR-1512, BR-1503).
- **VC-1519** `[unit]`: Through the HTTP handlers: the 201 and 200 move responses with a card played contain `leader` on each `card-played` event and `currentTrickLeader` in the view; `GET /api/games/{id}` contains `currentTrickLeader`; their other fields, shapes and status codes equal the pre-spec responses (FR-1513).
- **VC-1520** `[unit]`: After a move, the commit read back from storage (`eventsSince`, `GET ?since=`) has no `leader` key on any `card-played` event, while the response to that same move had it (FR-1512, FR-1513, BR-1503).
- **VC-1521** `[manual]`: With `prefers-reduced-motion: reduce` and a new leader → the ring and tag appear with no movement or scaling; without it, the entering card runs ≤ 400 ms on `transform` and `opacity` only (NFR-1503).
- **VC-1522** `[unit]`: Token contrast: `--leader` against `--felt` ≥ 3 : 1, `--leader-edge` against `--card-face` ≥ 3 : 1, and the tag text against its background ≥ 4.5 : 1, in light and dark; `[manual]` check of the dimmed cards' marks ≥ 3 : 1 in both themes (NFR-1502).
- **VC-1523** `[jsdom]`: The UI never computes the leader: no module under `app/_client` imports `trickWinner`, imports a value from `src/**`, or compares card ranks to pick a leader (a source scan test), and the mark follows the event's `leader` even when it names a card that is not the highest rank shown (BR-1501).
- **VC-1524** `[unit]`: A diff against the base commit shows that, under `src/**` and `app/api/**`, only the files named in §7 changed (`tests/**`, `specs/**` and `docs/**` are excluded from this check), and that no dependency or image file was added anywhere (BR-1504, BR-1507).
- **VC-1529** `[jsdom]`: A 200 move response whose `card-played` events carry no `leader` (retry / race winner) and whose view has `currentTrickLeader = s` → no mark during the animation; once the queue empties, or after `Saltar`, the mark is on seat `s`'s play (FR-1513, FR-1514).
- **VC-1525** `[jsdom]`: With the leading card played by the seat that has the `Turno` badge and `highlightSeat` → the `Turno` badge, the seat ring and the card's leader ring all render (BR-1505).
- **VC-1526** `[jsdom]`: Every new Spanish string (`Va ganando`, `, va ganando`) is read from `app/_client/copy.ts`; no JSX or TSX under `app/_client` contains the literal (BR-1506).
- **VC-1527** `[manual]`: End to end, a 4-seat game on `pnpm dev`: play a full hand of ≥ 3 tricks at 1280 × 800 and again at 375 × 667. In every trick each card stays at its seat's spot, the trump card stays at its position, the ring moves to the new leader as each card lands and disappears when the trick is cleared, and the winner's ring was on the last card before the clear (FR-1501–FR-1509, FR-1514).
- **VC-1528**: Regression: `pnpm test` and the production build pass; the spec 13 accessible names other than those named in FR-1503 and FR-1507 are unchanged (NFR-1505).

## 9. Open Questions

None.

## 10. Assumptions

- A-1: On phone widths, drop spots sit in the centre band of the felt by seat direction, not attached to each seat box (FR-1502). Growth of the felt's height below 768 px is accepted as in scope and has no ceiling; only the sticky hand region staying reachable and no horizontal scroll are required (NFR-1501). The known limit "6 seats at 375 × 667 is 826 px tall" (spec 13) will be re-recorded at freeze.
- A-2: Copy `Va ganando` is used both for the live leader and for the last card of the trick before `trick-won` clears it (the winner is the leader at that moment); no separate `Ganó` tag is shown on the felt (the `Última baza` dialog keeps `Ganó <name>`).
- A-3: The dimming value (opacity 0.7) is a visual default; it started at 0.6 and was raised because at 0.6 the Spanish deck's marks fell to 2.87 : 1 against the dimmed face on the light felt (NFR-1502 floor 3 : 1). If the floor is not met again, the opacity is raised (never lowered), keeping FR-1506's requirement that the leader be distinguishable without colour.
- A-4: Games already stored keep working. Events re-read from storage never carry `leader`, so replaying them shows no mark; a view adopted without animation (load, 409, recovery) carries `currentTrickLeader`, computed live from the stored state, and shows it (FR-1512, FR-1514). Only 201 and 200 responses animate (per spec 09); those carry `leader` except a 200 that returns an already-committed request (retry, race winner), whose cards show no mark while animating and whose final mark comes from the view (FR-1514).
- A-5: For a request that applies a new move (or creates the game), the service must hand the response the engine's events with `leader` while storing them without it; how it does so (carry the in-memory events through, or stamp them) is a planning decision that must satisfy FR-1513 and VC-1520. The retry and race-winner paths return stored events and are not required to restore `leader` (FR-1513).
