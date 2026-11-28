# Iteration 6: Trick pile, last trick dialog and hand region

Commit: message `Phase 13: central trick pile, last-trick dialog and fixed hand region`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1305: `pnpm vitest run --project ui tests/ui/trick-pile.test.tsx` -> 4 plays give 4 cards named `<name>: <card>`, slots top/right/bottom/left, rotation var; empty trick gives the placeholder named `Baza actual`. PASS.
- VC-1306: `tests/ui/seat-layout.test.ts` (iteration 5) -> `playRotationDeg` deterministic, within [-8, 8], seats 0-5; still passing in the full run. PASS.
- VC-1307: `tests/ui/last-trick-dialog.test.tsx` -> `Última baza` is `btn-secondary`, no `<dialog>` and no `Ganó Bot 2` before the click; click calls `showModal` on the `<dialog>` holding `Ganó Bot 2` and both plays; `Cerrar` calls `close`, `close` event gives focus to `Última baza` (also for an Escape-style `close` event); absent with `lastTrick` null is covered by `table.test.tsx` ("omits ... last trick") and by `game-page.tsx` rendering it only when non-null (`animation.test.tsx` asserts the button after a trick-won). PASS.
- VC-1355 (last-trick half): same file -> exactly one `<dialog>`, no `[role="dialog"]`. PASS (rules dialog and the score sheet's explicit `role="dialog"` remain for iterations 7/8).
- VC-1300 (complete): `table.test.tsx` and `last-trick-dialog.test.tsx` -> `[data-part=hand-region]` is not inside the felt, is its next sibling, and holds the bid bar and the hand. PASS.
- VC-1353 (partial): `last-trick-dialog.test.tsx` -> with the dialog open the region is still the felt's next sibling. PASS.
- VC-1348 literal text: `tests/ui/static-rules.test.ts` with `trick-pile.tsx`, `dialog.tsx`, `last-trick-dialog.tsx` listed. PASS.
- VC-1310 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137`, headless Chrome 158 over CDP at 1280x800, light and dark, games from `POST /api/games` (`aiCount` 3), once at bidding (13 cards) and once after one completed trick (12 cards, `Última baza` visible). Console values: `scrollHeight` 800 <= `innerHeight` 800 (all four runs), `scrollWidth` 1280, hand cards all on one row (one distinct top), card width 72px; bidding run: felt y 87-552, region y 558-754. First attempt failed (scrollHeight 866 while bidding: felt 529px tall); fixed by tightening felt padding/gaps, trump size, pile height, page padding. Screenshots of light g4 and dark g4t inspected.
- VC-1309 (manual) PASS. Same setup at 375x667 (mobile emulation), 3 seats (`aiCount` 2) x 17 cards, light and dark. Visible area per card measured with `elementFromPoint` over each `li`: 17 cards, minimum 48 x 51 px (>= 44 x 44). Hand region (bid bar + 3 hand rows, 395px tall): bottom = 667 = `innerHeight` at scrollY 0, 150 and max (161); `scrollWidth` 375 = `innerWidth`. First run showed bottom 651 at the end of the page (16px main padding); fixed by removing the bottom padding on phones. Screenshot (light, scrolled 150) inspected.
- VC-1356 (manual, last-trick dialog) PASS with a note. Headless Chrome 1280x800, game with a last trick, button focused and opened with Enter: `dialog.open`, `:modal` true, focus on `Cerrar` (inside). `Tab` x4: focus alternated between `Cerrar` and `BODY` (the browser UI, a modal with one control); it never reached a page control behind the dialog. `Escape`: dialog removed, `document.activeElement` = `Última baza`. Reopened and clicked `Cerrar`: dialog removed, focus `Última baza`. Not checked: Firefox/Safari, a screen reader.
- `pnpm typecheck` exit 0; `pnpm lint` (eslint zero warnings + prettier) clean; `pnpm vitest run --project ui` -> 33 files, 406 passed. PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `app/_client/trick-pile.tsx`, `trick-pile.module.css`, `dialog.tsx`, `dialog.module.css`, `last-trick-dialog.tsx`, `last-trick-dialog.module.css`, `tests/ui/trick-pile.test.tsx`, `tests/ui/last-trick-dialog.test.tsx`, `tests/ui/support/dialog.ts`, `iterations/06-trick-pile-hand-region.md`.
Changed: `app/_client/table.tsx` (TrickPile, hand region, `bidBar` prop, last trick removed), `table.module.css`, `game-page.tsx` (`LastTrickDialog` in `.bar`, `bidBar` passed to `Table`), `game-page.module.css` (`.ready` padding, `.bar` margin), `copy.ts` (`playAria`), `tests/ui/table.test.tsx`, `animation.test.tsx`, `moves.test.tsx`, `full-game.test.tsx`, `static-rules.test.ts`, `CONTEXT.md`, `DECISIONS.md`.
Deleted: none.

## Deviations
- Added `tests/ui/support/dialog.ts` (the dialog stub helper), not in the plan's Touches list; the plan asked for stubbing in tests or `setup.ts`. `hand.module.css` was not changed (phone overlap from iteration 3 was enough).
- Hand `h3` (`Tu mano`) and pile `h3` (`Baza actual`) are visually hidden (sr-only) to save height; texts kept for tests and screen readers.
- Spec 09 test updates (markup moved/renamed): trick cards are named `<name>: <card>`; the pile placeholder is an image named `Baza actual`, so VC-933's "no images" and VC-932's `trickCards` exclude it; the last trick is checked through the `Última baza` button; `controls()` helpers (`moves`, `animation`, `full-game`) exclude `Última baza`. No behavior assertion weakened.
- New decision D-005.

## Gotchas
- jsdom lacks `showModal`; `Dialog` calls it with `?.`, tests stub with `stubDialog()`. `Escape` and the focus trap are verified only in the real browser.
- The pile card `span` is `role=img`; `data-seat` is reserved for `Seat` (tests query `[data-seat]`), so pile cards use `data-play-seat`.
- Sticky only holds inside `section.table`; bottom padding of `.ready` must stay 0 on phones.
- `sed -i` without an extension fails on macOS; use python for edits.

## For the next iteration
- Iteration 7: use `Dialog` for the rules dialog (own `open` state, opener ref, `labelledBy` id, children = content; `Cerrar` is built in, so drop the one in `rules-button.tsx`); extend VC-1355 (`dialog` count, no `[role=dialog]`) and use `stubDialog()`.
- Iteration 8: banner and `Mano N de M` still push the felt/hand region down on desktop; make banner/notice overlays (VC-1308, second half of VC-1353). Score sheet still has explicit `role="dialog"`.
- Iteration 9: animate `[data-part="pile-card"]` (it uses `transform` for position; animate `translate`/`opacity` or the inner `.face`) and `Seat` indicators.
- Phone hand region is 395px with 17 cards while bidding; iteration 10 may want to note it in the manual checklist.
- Remaining unassigned button levels: `Nueva partida` links, `Empezar partida`, `Continuar partida`, `Cómo se juega`.
