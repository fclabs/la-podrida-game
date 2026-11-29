# Iteration 8: Game-over, states, score sheet and overlays

Commit: message `Phase 13: restyled game-over, error panels, score sheet and overlays`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1323: `pnpm vitest run --project ui tests/ui/score-sheet.test.tsx` -> data assertions (rows, columns, totals, live statuses) unchanged; only the lookup changed from role `dialog` to `region` named `Planilla`; also asserts no `[role="dialog"]`. PASS.
- VC-1324: `tests/ui/game-over.test.tsx` -> places 1, 1, 3, 4: two rows `data-highlight="true"` (place 1), rows `data-place` 1/1/3/4, `Nueva partida` link to `/` with `btn-primary`. PASS.
- VC-1325: `tests/ui/load.test.tsx` -> no-access, 401/404/410 and load-failed keep their texts and actions; each message (`role=alert`) and its action sit inside `[data-part="state-panel"]`; actions are `btn-primary`. PASS.
- VC-1326: `tests/ui/moves.test.tsx` "notices" (unchanged, 4 s fake timers, text gone) plus `notice-overlay.test.tsx` (notice is `role=status`, null message renders nothing). PASS.
- VC-1308 / VC-1353 (complete): `tests/ui/notice-overlay.test.tsx` -> with a banner, a notice and the hand line, the nodes before the hand region in `section.table` equal the plain table (`['felt']`); banner, notice and hand line are inside the felt; with a last-trick dialog open as well the hand region is still the felt's next sibling; overlay CSS is `position: absolute`. PASS.
- VC-1354: `tests/ui/containers.test.ts` -> game page and score sheet both use the `container` class, state panels and `/` use `container-narrow`; `globals.css` has `.container` 100% / 16 px, and at `min-width: 1024px` 1120 px / 24 px. PASS.
- VC-1355: no `role="dialog"` anywhere (score sheet test, rules and last-trick tests unchanged). PASS.
- VC-1348 (literal text): `tests/ui/static-rules.test.ts` now lists `game-over.tsx`, `score-sheet.tsx`, `banner.tsx`, `notice.tsx`, `game-page.tsx`. PASS.
- VC-1327 (manual) PASS. Dev server `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137`, headless Chrome over CDP (port 9555), 375 (mobile emulation), 768 and 1280, light and dark; screenshots looked at: game-over (felt panel, highlighted winner row in `--highlight`, avatars, serif title, primary `Nueva partida` with a visible border), no-access, game-gone and load-failed panels (centred surface card, `--danger` message with left rule, primary action), banner (surface card at the felt centre), notice (surface card with `--danger` border at the felt bottom), hand-line chip on the felt edge. Consistent with the table in both themes. `scrollWidth <= innerWidth` was `true` for every state/viewport/theme combination (3-seat game finished through the API, 327 moves). Score sheet, 29 rows: container 1120 px wide at 1280, no role, 0 dialogs; `document.scrollWidth` 375/768/1280 vs `innerWidth` 375/768/1280 (`true`); the table scrolls inside its box (741 vs 343 at 375). Banner/notice sampling every 100 ms: no banner-caused movement of the felt or hand region (desktop felt y/height constant while the banner showed; region y moved only with the replay's own state changes, e.g. trump/pile). A notice (409 forced by a move made out of band) showed `La partida avanzó; se actualizó la mesa.` and was gone after 4.3 s. Also NFR-1301 re-check after the `.bar` change: 4 seats, 12 cards, last trick present, 1280x800 and 1024x768 `scrollHeight` = `innerHeight`. Not checked: Firefox/Safari.
- `pnpm typecheck` exit 0; `pnpm lint` (eslint zero warnings + prettier) clean; `pnpm vitest run --project ui` -> 36 files, 426 passed. PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `tests/ui/containers.test.ts`, `tests/ui/notice-overlay.test.tsx`, `iterations/08-states-score-sheet-overlays.md`.
Changed: `app/_client/game-over.tsx` + `.module.css`, `score-sheet.tsx` + `.module.css`, `banner.module.css`, `notice.module.css`, `game-page.tsx` + `.module.css`, `table.tsx` + `.module.css`, `seat.tsx` (exports `Avatar`), `tests/ui/{animation,game-over,load,score-sheet,static-rules,tap-targets}.test.*`, `CONTEXT.md`, `DECISIONS.md`.
Deleted: none (rules removed inside files: `game-page.module.css` `.page`, `.link`; `game-over.module.css` old `.link` body).

## Deviations
- `seat.tsx` and `table.tsx` / `table.module.css` are not in the iteration's Touches. `seat.tsx` only gained an exported `Avatar` (the carry-over says to reuse the seat avatar styling); the table files were needed because the overlays must live inside the felt (D-006).
- `banner.tsx` and `notice.tsx` have no code change (only CSS); `Notice` moved from `game-page.tsx` into the `Table` `notice` prop.
- Score sheet `role="dialog"` removed (spec 13 VC-1355 is explicit; BR-1303 yields to it). Spec 09 tests that found it by role now use `region` / `[data-part="score-sheet"]`.
- `.bar` now wraps and has a 12 px bottom margin (and `.ready` lost its 8 px top padding), so the hand-line chip does not collide with the buttons and the phone bar no longer squeezes the toggle; felt position at desktop unchanged (y=56).
- `tap-targets.test.ts`: game-over `.link` entry removed (button size comes from the global `.btn-primary` entry).

## Gotchas
- Absolute children of the felt: a child with `position: absolute` does not take a grid cell, so the felt layout is unchanged.
- The score sheet panel is a fixed scroll container, so on desktop its own scrollbar shifts the container by half a scrollbar (x=65 vs 73); widths are equal.
- The felt's height follows its content, so the hand region's y can differ between replay states; only the banner/notice are guaranteed not to move it.

## For the next iteration
- Iteration 9 (motion): `Seat` indicator `[data-part=indicator]` and the pile cards `[data-part=pile-card]` are the targets; hand-line chip, banner and notice are absolutely positioned with `transform` for centring, so animate them with `translate`/`opacity` only if at all (not required).
- Animations must not change `.felt` `position: relative`.
- Iteration 10 manual checks still owed: VC-1301 (container margins within 2 px, mind the sheet's scrollbar), VC-1327 full game-over / errors on a real device, VC-1344 full 4-player game.
