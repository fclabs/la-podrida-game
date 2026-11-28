# Iteration 5: Felt table and seats

Commit: message `Phase 13: felt table with seats around an oval`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1300 (first half): `pnpm vitest run --project ui tests/ui/table.test.tsx` -> 4-seat game: seats, trump and current trick inside `[data-part=felt]`, `Tu mano` block outside and after it. PASS.
- VC-1303: `pnpm vitest run --project ui tests/ui/seat-layout.test.ts` -> n=2..6 with you=0 exact lists; you=1 and n-1 rival order clockwise with wrap. PASS.
- VC-1306: same file -> `playRotationDeg` deterministic, within [-8, 8] for seats 0-5. PASS.
- VC-1304: `pnpm vitest run --project ui tests/ui/seat.test.tsx` -> `1 / 12`, `0 / —`, name `Fede (vos), Pedido: 3, Bazas: 0, Cartas: 12` (+ `, Repartidor`, `, Turno`). PASS.
- VC-1346: table.test.tsx -> `Triunfo` + card; `En mano del repartidor` only when `trumpCardInDealerHand`. PASS.
- VC-1347: table.test.tsx (seat 2 highlighted, no `Turno`; then none highlighted and seat 2 shows `Turno`) and the existing VC-935 test in animation.test.tsx. PASS.
- VC-1348 literal text: `pnpm vitest run --project ui tests/ui/static-rules.test.ts` with `seat.tsx`, `table.tsx`, `seat-layout.ts` in `LITERAL_TEXT_FILES`. PASS.
- VC-1302 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137`, headless Chrome over CDP, `POST /api/games {humanName, aiCount: 5}` (6 seats), light and dark, screenshots of all four combos inspected (1280 light, 1280 dark, 375 light). 1280x800: human centre x 633 = felt centre x 633 (bottom centre); seat 1 `left` x=140, seats 2/3/4 top row, seat 5 (last) `right` x=1006. 375x667: rivals at (31,124) (138,124) (245,124) then (31,274) (138,274): 3 then 2 per row; human bar x=31 w=313 y=518..566 inside the felt (y 109..581), above the hand block (y 593). `scrollWidth` 375 = `innerWidth` both themes. Not checked: 768 width, other browsers.
- VC-1301 (partial, manual) PASS. 1280x800: `main.container` x=73, width 1120; viewport clientWidth 1265 (15px scrollbar) so right margin 72: 1px difference, within 2px. Score sheet width is iteration 8.
- `pnpm typecheck` exit 0; `pnpm lint` exit 0 (zero warnings); `pnpm vitest run --project ui` -> 31 files, 395 passed. PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `app/_client/seat-layout.ts`, `seat.tsx`, `seat.module.css`, `tests/ui/seat-layout.test.ts`, `tests/ui/seat.test.tsx`, `iterations/05-felt-table-seats.md`.
Changed: `app/_client/table.tsx`, `table.module.css` (rewritten), `game-page.tsx` (ready `main` uses `container`), `game-page.module.css` (`.ready`), `copy.ts` (`seatIndicator`, `seatAria`), `tests/ui/table.test.tsx`, `animation.test.tsx` (`seatText` reads aria-label + text), `tap-targets.test.ts`, `static-rules.test.ts`, `CONTEXT.md`, `DECISIONS.md`.
Deleted: none.

## Deviations
- The current trick is not replaced by an empty placeholder: the old plays list stays inside the felt centre (`data-part="trick-pile"`), so spec 09 trick tests keep passing; iteration 6 swaps it for the pile. The last-trick block stays in the page flow, outside the felt.
- Seat labelled counts (`Cartas: 2`) are no longer visible text; they live in the seat's `aria-label`, so `table.test.tsx` and `animation.test.tsx` read the accessible name (same values asserted).
- `tap-targets.test.ts` "seats wrap" assertion replaced by "felt is a 3-column grid" (the seats no longer use flex-wrap).
- New decision D-004.

## Gotchas
- `grid-column: auto` after `grid-area` resets the column: the first manual run showed the human at the left edge because of it.
- `ul` with `display: contents` is given `role="list"` to keep list semantics in Safari.
- Dev server overlay (the Next `N` button) shows in screenshots; it is dev only.

## For the next iteration
- Mount the trick pile in `.pile` (`[data-part=trick-pile]`, inside `.center` beside `.trump`); use `seatSlots` and `playRotationDeg`; keep the `Baza actual` placeholder name.
- The hand block `div.hand` is still inside `section.table` after the felt and last-trick block; make it a separate region with the bid bar (bid bar still renders after `Table` in `game-page.tsx`).
- The last-trick block (`.trick`) and banner are still in page flow.
- Seat and felt sizes: at 1280x800 with 6 seats the felt is 508px tall and the hand sits below (page scrolls); NFR-1301 is checked for 4 seats in iteration 6/10.
