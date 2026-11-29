# Iteration 10: Verification, measurements and documentation

Commit: message `Phase 13: verify UI redesign and document it`; SHA reported by the implementer (a commit cannot contain its own hash).

Environment: `FILE_STORE_DIR=/tmp/podrida10 pnpm dev -p 3137` (the documented `pnpm dev` works), headless Chrome 1280x800, 768x1024 and 375x667 (mobile emulation) over CDP; scripts in the session scratchpad (not committed). Console watch: `Runtime.exceptionThrown`, console error/warning, `Log` entries; the only entry in every run was the `/favicon.ico` 404 (app has no icon).

## Full regression
- `pnpm typecheck && pnpm lint && pnpm test && pnpm test:sim && rm -rf .next && pnpm build` -> exit 0. `pnpm test`: 138 files passed (1 skipped), 2261 tests passed (30 skipped); `pnpm test:sim`: 5 files, 3605 tests. PASS. (`pnpm lint` re-run after the docs edits, see final check.)
- VC-1342: `git diff --name-only 73397be..HEAD -- src app/api` -> empty. PASS.

## Measurements
- NFR-1305: `rm -rf .next && pnpm build && pnpm measure:bundle` -> JS gzip 197071 bytes (192.45 KB), 9 files; baseline 193381; delta +3690 B (3.6 KB) <= 20480. PASS.
- NFR-1304: woff2 71748 bytes (70.07 KB), 2 files (`ls .next/static/media`, `wc -c`) <= 200 KB. PASS.
- NFR-1300 (scrollWidth <= innerWidth): PASS at 375, 768 and 1280, light and dark, for `/`, 6 seats x 8 cards, 3 seats x 17 cards, 4 seats x 12 cards with last trick, finished 3-seat game (game-over), 29-row score sheet (rows counted = 29), no-access panel. At 1280 the pages with a page scrollbar report 1265/1280 (scrollbar), still `true`. Command: `document.documentElement.scrollWidth <= innerWidth`.
- NFR-1301 / VC-1310: 1280x800, 4 seats, 13 cards (bidding), light and dark: scrollHeight 800 <= innerHeight 800, hand one row (1 distinct top). PASS. (Also true earlier with a last trick, 12 cards.)
- NFR-1303 / BR-1307 / VC-1309: at 375, every button/link/select/input outside the hand measured >= 44x44 (17 cards state: 22 controls; 6 seats: 13; 4 seats + last trick: 5; `/`: 8; none small). Overlapped cards, visible area by `elementFromPoint` sampling: 17 cards min 48x51, 8 cards 48x54, 13 cards 48x51, both themes. Sticky region: bottom = 667 = innerHeight at scrollY 0, 131 and max. PASS.
- NFR-1302: automated `design-tokens.test.ts` (VC-1350) in the full run. Browser pass (VC-1337), computed colours: text/body 7.33, secondary text 15.1/15.3, card rank 16.76, card suit marks worst 5.53 (all >= 4.5); secondary button border vs page 5.43 light / 8.18 dark, felt edge vs page 9.71 light / 5.40 dark, focus ring (solid 3px, offset 2px) 5.43 / 8.18 (all >= 3), at 1280 and 375. PASS.
- NFR-1306: static keyframes test (full run) plus observed animation properties only `transform` and `opacity` (VC-1340). PASS.
- NFR-1307: WAIVED for browsers not checked (Firefox, Edge, Safari, iOS): only headless Chrome was checked; user waived device testing. Claimed only for Chrome.

## Manual criteria
- VC-1301: PASS. 1280x800: game container x=80, w=1120, margins 80/80; score-sheet container x=65, w=1120, margins 65/65 (panel clientWidth 1250 because the panel has its own scrollbar next to the page's). Left/right asymmetry 0 px in both, widths equal; the x difference is scrollbar width only. No fix needed.
- VC-1302: PASS. 6 seats at 1280: human x=640 = felt centre 640 (bottom), seat 1 `left` (x=207), seats 2-4 top-left/top/top-right, seat 5 `right` (x=1073). 375: rivals per row {3, 2}; human bar bottom 354 <= region top 375 at max scroll (page 826 px tall, so the bar needs a scroll; at scroll 0 the sticky region covers it, see gotchas).
- VC-1315: PASS. 1280: card 72x104, radius 8px, shadow `0 2px 6px rgba(0,0,0,.28)` light and `0 2px 8px rgba(0,0,0,.7)` dark; 375: 56x80.
- VC-1322: PASS. Screenshots looked at (1280 dark bidding, 1280 light with last trick, 375 bidding): filled bid buttons, outlined `Planilla`/`Última baza`, text `Saltar`/toggle; focus (Tab to the toggle) draws a 3 px outline in light and dark.
- VC-1327: PASS. Looked at screenshots of game-over (1280 dark, 768 dark, 375 light), score sheet (1280 light, 375 dark, 29 rows), no-access panel (768 light, 375 dark), 6-seat table at 375 light; consistent with the table, both themes; scrollWidth true everywhere (table above).
- VC-1334: PASS. OS dark + `Sistema`: `data-theme` absent, bg rgb(18,22,19). Click `Claro`: data-theme light, bg rgb(244,241,234), stored `light`. Reload with stored light under OS dark and stored dark under OS light: `data-theme` already set at the first `readystatechange` (before first paint), `aria-pressed` corrects after mount. `Sistema` writes `system`.
- VC-1335: PASS. Felt rgb(46,125,79) light, rgb(23,74,48) dark; card face rgb(255,253,248) in both.
- VC-1336: PASS. Computed font: wordmark `h1`, card corners, hand line = display (Playfair 700 loaded); seat names/body = body (Inter 100-900 loaded); `document.fonts.check` true for both. Requests of type Font: 2, both `http://localhost:3137/_next/static/media/*.woff2`; zero requests to other origins. Total 71748 B.
- VC-1337: PASS (see NFR-1302).
- VC-1340: PASS. `getAnimations()` recorder, 1280x800, a played 4-seat game from `/` without `Saltar`: `pileEnter` 350 ms (`transform`+`opacity`, 23 runs, from the bottom/top/left/right offsets, opacity 0), `bidPop` 280 ms (`transform`, 4 runs, all four slots); `[data-motion=enter]` and `[data-motion=pop]` seen; no animation for trick-won (pile just clears). By API, not frame by frame.
- VC-1341: PASS (CDP `prefers-reduced-motion: reduce` emulation): same script recorded 0 animations while bids and cards played; hooks still present, pile and indicators at end state. Not checked with a real OS setting.
- VC-1356: PASS in headless Chrome. Both dialogs (`Última baza`, `Cómo se juega`): `:modal` true, 0 elements with `role=dialog`; `Tab` x8 and `Shift+Tab` x4 only ever focused `Cerrar` or the browser (`body`), never a page element; `Escape` removed the dialog and focus was on the opening button; `Cerrar` likewise.
- VC-1344: PASS. Complete 4-player default-preset games played through the UI (name, 3 rivals, bid/card buttons and `Saltar`), 200 human moves each, game-over with ranking and `Nueva partida` link reached: 1280x800 light, 1280x800 dark, 375x667 (mobile emulation) light, 375x667 dark. Console: no exception, error or warning (hydration included; dev server) apart from the favicon 404. scrollWidth <= innerWidth sampled every 15 steps: 0 violations. NFR-1300/1301 and NFR-1304/1305 as above.
- VC-1345: WAIVED. Reason: only headless Chrome was checked; user waived device testing.

## Documentation
- `docs/development.md` section 17: 17.1 (modules, components), 17.6 (table, seats, pile, bid bar, dialogs, cards, copy), 17.7 (tokens, themes and `la-podrida:theme`, fonts, containers, button levels, breakpoints, CSS-only rule, motion, `pnpm measure:bundle` and budgets), 17.8 (dialog stubs, new test files), 17.9 (extended 15-step checklist with console expressions and worst cases), 17.10 (new limitations incl. local fonts, theme flash, Chrome-only checking). `README.md`: UI paragraph, first-run text, `pnpm measure:bundle` row. `docs/implementation.md`: no phase for this redesign, unchanged.
- Gate: `rg -n "13-ui-visual-redesign|plan-artifacts|iterations/" docs README.md` -> no output. PASS.
- Commands documented were run: `pnpm dev -p 3137` (server ready, pages served), `pnpm measure:bundle` (output above).
- DECISIONS audit: no `D-?` placeholders (D-001..D-007). In the docs: D-001 (17.7 Fonts, 17.10), D-002 (17.7 fallback after the variable), D-003 (17.6 Cards), D-004 (17.6 Where seats sit; grid-area details internal), D-006 (17.6 Banner/Score sheet/dialogs), D-007 (17.7 Motion; per-slot direction at all widths and the bid-made inference are internal, not documented). D-005 (name wrapper on pile cards) judged internal; only the resulting accessible name is documented.

## Files
Changed: `docs/development.md`, `README.md`, `specs/13-ui-visual-redesign-plan-artifacts/CONTEXT.md`. Added: this record. No code files changed; no fixes were needed.

## Deviations
- Fonts via `next/font/local` (D-001, user decision) instead of `next/font/google`; docs describe local fonts.
- Headless Chrome mobile emulation, not the DevTools device toolbar or real hardware. VC-1345 and NFR-1307 (other browsers) WAIVED by the user.

## Gotchas
- With 6 seats on a 375x667 phone the human bar is under the sticky region at scroll 0 (page 826 px tall); it is visible above the region after scrolling. Documented in 17.10.
- zsh does not word-split `$var`; pass script arguments explicitly.
