# Frozen: Spec 15 — Table layout fixes (drop spots at the seats, trump at the left quarter, live trick leader)

Source: `specs/15-table-layout-fixes.md` (plan `specs/15-table-layout-fixes-plan.md`, verify report `specs/15-table-layout-fixes.verify.md`)
Status: SHIPPED
Frozen: 2026-11-30
PR / commit: https://github.com/fclabs/la-podrida-game/pull/23 (squash-merged as `7ab4b3e`)

## Purpose

On the game table, every card played in a trick landed in one central pile, so the cards overlapped and the earlier ones were hard to read; the trump card sat beside that pile and competed with it for the centre; and nothing told the player which card was currently taking the trick. Each played card now stays in front of the seat that played it, the trump card sits at the left quarter of the table so the centre is free, and the card currently winning the trick is marked. Because the UI may not decide rules, the server (which already knows the trick winner rule) exposes the current leader of the trick. The human player benefits.

## What it does

- Each play of the current trick is shown in the drop spot of the seat that played it; no two plays share a spot. At 768 px and wider the spot sits between the seat box and the felt centre; below 768 px the spots sit in a centre band arranged by seat direction (top, sides, bottom).
- A played card never covers a seat's name, avatar, card-count stack or `tricksWon / bid` indicator at 375 × 667, 768 × 1024 and 1280 × 800.
- The DOM is identical at every width (CSS only differs); each play keeps the accessible name `<player>: <card name>`, the hidden heading `Baza actual` stays, and an empty trick shows no card and no `role="img"` element.
- The trump card (with `Triunfo` / `En mano del repartidor`, or the `Sin triunfo` label with no trump) is vertically centred on the felt, horizontally centred 25 % from the left edge at 768 px and wider, and in the left part of the centre band on phones, overlapping no drop spot or seat box.
- The card that currently leads the trick has a two-tone ring (`--leader-edge` inner line, `--leader` outer ring) and no text label; its accessible name is `<player>: <card name>, va ganando`.
- The other cards of the trick are dimmed to opacity 0.7 while a leader is known; with one card on the table nothing is dimmed.
- The mark moves to the new leader as each card lands, with no animation of its own, and clears with the trick on `trick-won`; event delays (600 ms card, 1200 ms trick) are unchanged.
- The engine puts `leader` on each `card-played` event and `currentTrickLeader` on the table view, both from the existing `trickWinner` (hand trump suit, game deck); the view value is `null` with no plays.
- `leader` is optional and never stored: it is stripped before a commit is written, so stored events (and every event re-read from storage) have no `leader`, and games stored before this spec load and replay unchanged.
- The 201 and the new-move 200 carry `leader` on `card-played` events; a retry or race-winner 200, `?since` reads and 409 do not; every response with a view carries `currentTrickLeader`.
- A view adopted without animation (load, 409, recovery) shows the mark from `currentTrickLeader`; when an animated update's queue empties (or `Saltar` is used) the mark is synced to the adopted view's `currentTrickLeader`, so events without `leader` still end on the correct mark.
- The UI never computes the leader and imports no value from `src/**`; `leader` marks the seat named by the server even if it is not the highest rank shown.
- The leader ring never replaces the `Turno` badge or the seat's highlight ring; all Spanish text is in `app/_client/copy.ts`; responsiveness uses CSS media queries only (one breakpoint, 768 px), with no new dependency or image.

## Public interfaces / data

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

Copy additions (`app/_client/copy.ts`): the accessible-name suffix `, va ganando`. No visible text label is drawn on the card.

## Key decisions

- The server computes the live leader and the UI only renders it: the server is the only rules authority (per specs 09 and 13), and the engine's existing `trickWinner` stays the single implementation (including no-trump hands).
- `leader` is optional and stripped before storage: old games keep loading and a rollback cannot leave stored events that an older strict schema rejects. `currentTrickLeader` is optional on the view only so a new client tolerates a not-yet-upgraded server during a deploy.
- The ring is two-tone (`--leader` against the felt, `--leader-edge` against the card face) because no single colour reaches 3 : 1 against both in the light theme. `--highlight` is not used for it.
- Non-leaders are dimmed to 0.7, not 0.6: at 0.6 the Spanish deck's `bastos` marks fell to 2.87 : 1 on the light felt, below the 3 : 1 floor. If the floor is missed again, raise the opacity, never lower it.
- No visible text label: it was removed after review so the ring alone marks the leader; the `, va ganando` suffix stays in the accessible name so the leader is not conveyed by colour alone.
- On phones the drop spots sit in a centre band by seat direction rather than attached to each seat box, and no-overlap wins over the exact trump position; with 5–6 seats the second rival row starts in column 2, and with 4 or fewer seats the centre band has 60 px of extra height (uses `:has()` / `:nth-child(n of S)`).
- Layout is CSS only, with `clamp()` and one breakpoint (768 px); no `matchMedia`, `innerWidth` or `resize` handling.
- Responses that return already-stored events (retry, race winner) are not required to restore `leader`; the mark then comes from the view when the animation queue empties.

## Known limits (still true at freeze)

- Contrast: `--leader` ≥ 3 : 1 against the felt, `--leader-edge` ≥ 3 : 1 against the card face, in both themes; marks of dimmed cards ≥ 3 : 1 against the dimmed face.
- The entry of a played card lasts ≤ 400 ms (measured 280 / 350 ms), `transform` and `opacity` only; no movement under `prefers-reduced-motion: reduce`.
- Pages scroll on phones: 375 × 667 is 724 px tall with 3–4 seats and 745–747 px with 6 seats (spec 13's 826 px figure for 6 seats is superseded); the hand region stays sticky. At 1280 × 800 the 4-seat, 13-card case has no vertical scroll (800 px), but smaller hands with 3–4 seats measured 827 px.
- 320 px wide with 6 seats is a known limit: cards can overlap.
- Verified in Chrome only (no Firefox or Safari); the layout needs a browser with `:has()` and `:nth-child(n of S)`.
- A retried move (or race winner) shows no leader mark while it animates.
- The Spanish deck's dimmed-mark contrast is covered by a unit test, not a browser run (the Spanish deck is not reachable from the UI).

## Deliberately excluded

- Any change to rules, trick-winner logic, scoring, legal moves, event order or event delays; migrating or rewriting stored games and events.
- A fly-to-winner animation, sound, drag-and-drop; changes to the `Última baza` dialog (it keeps `Ganó <name>`), seat card, hand, bid bar, score sheet, theme or fonts; a special spectator view.
