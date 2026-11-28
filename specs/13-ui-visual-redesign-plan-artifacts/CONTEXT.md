# CONTEXT (after Iteration 6)

## Current state
- Branch `phase-13-ui-redesign`, BASE = `73397be` (verified with `git log`). Iteration 1: tokens, fonts, containers, bundle script, two static tests. Iteration 2: theme toggle (`theme.ts`, `ThemeToggle`, layout inline script). Iteration 3: redrawn `CardView`, new `CardBack`, overlapping `Hand`, card size tokens. Iteration 4: all-numbers `BidBar`, `bidOptions`, global button level classes. Iteration 5: felt table, `Seat`, `seat-layout.ts`, game page uses `.container`. Iteration 6: `TrickPile`, native `Dialog`, `LastTrickDialog`, hand region (bid bar + hand) after the felt, sticky on phones.
- Markup changed by the toggle (iteration 2) and by the card faces (iteration 3: each card holds two `data-part="corner"` spans and a `data-part="mark"`/`monogram` centre; hand `ul/li` unchanged). Toggle: `/` has a `<header>` with `ThemeToggle`; the game ready view's `.bar` starts with `ThemeToggle`. `src/**` and `app/api/**` untouched.
- **Baseline (BASE, clean tree, `pnpm build` then `pnpm measure:bundle`)**: JS gzip total of `.next/static/chunks/**/*.js` = **193381 bytes (188.85 KB), 8 files**; woff2 total = **0 bytes**.
- After iteration 1: JS gzip 193381 bytes (unchanged); woff2 **71748 bytes (70.07 KB), 2 files** (limit 200 KB, NFR-1304). NFR-1305 allows JS gzip <= 193381 + 20 KB (20480) = 213861 bytes.
- Fonts are self-hosted via `next/font/local` (D-001), not next/font/google.

## File map
- `app/globals.css` - tokens (light `:root`, dark via `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) }` and `:root[data-theme='dark']`), box-sizing, base font, `.container`, `.container-narrow`.
- `app/layout.tsx` - `localFont` x2, variable classes on `<html lang="es">`, `suppressHydrationWarning`, `<head>` with an inline `<script>` (`THEME_SCRIPT`) that sets `data-theme` from `la-podrida:theme` when `light`/`dark`, inside try/catch.
- `app/_client/theme.ts` (pure), `theme-toggle.tsx` + `theme-toggle.module.css` (`.group`, `.option`, 44 px min size). `copy.ts` gained `themeLabel/themeLight/themeDark/themeSystem`.
- `app/_client/card-view.tsx` + `.module.css` (face), `card-back.tsx` + `.module.css` (back), `hand.module.css` (overlap), `tests/ui/card-faces.test.tsx` (VC-1311..VC-1314).
- `app/fonts/playfair-display-700-latin.woff2` (23316 B), `app/fonts/inter-variable-latin.woff2` (48432 B).
- `scripts/measure-bundle.mjs` - run via `pnpm measure:bundle` after `pnpm build`.
- `tests/ui/design-tokens.test.ts` (VC-1349, VC-1350), `tests/ui/static-rules.test.ts` (VC-1343, VC-1348 both halves; `LITERAL_TEXT_FILES` list at the bottom).
- `tests/ui/theme.test.ts` (VC-1332, VC-1333), `theme-toggle.test.tsx` (VC-1331, VC-1352), `layout-theme-script.test.tsx` (VC-1351; mocks `next/font/local` and the css import, reads the script from the layout element tree and runs it with `new Function`).

## Public interfaces
- Tokens (all defined in light and dark unless noted): `--bg --surface --text --muted --border --accent --accent-text --danger --highlight --felt --felt-edge --card-face --card-back --shadow --disabled-bg --disabled-text`. Suit tokens `--card-red --card-black --card-oros --card-copas --card-espadas --card-bastos` are defined once in `:root` (card face is light in both themes) and inherited by dark.
- Dark `--felt-edge` is a light green rim (#4f9a74) so the felt edge keeps 3:1 against the dark page; light `--felt-edge` is dark green.
- Dark palette duplicated in the media block and `[data-theme='dark']`; the test asserts they are equal. Keep them in sync.
- `data-theme` values: `light`, `dark`, `system` (absent = system). The toggle writes all three on click; the layout script sets only `light`/`dark`.
- `theme.ts`: `ThemeChoice`, `THEME_KEY = 'la-podrida:theme'`, `THEME_CHOICES`, `readTheme(storage|null): ThemeChoice` (`system` on any failure), `writeTheme(storage|null, choice): boolean`.
- `ThemeToggle` (no props): `role=group` named `Tema`, three buttons `Claro/Oscuro/Sistema` with `aria-pressed`; uses `useClientDeps().storage()`, so it must sit under `WithClientDeps` (both pages do). First render is `Sistema`; stored choice read in an effect.
- Rendered on `/` (header, top right) and the game ready view (first item of `.bar`). Not on loading/error/no-access states.
- Fonts: `--font-display` (Playfair Display 700), `--font-body` (Inter variable); set on `<html>` by next/font. The `html` rule is `font-family: var(--font-body), Inter, system-ui, ...`. Headings later use `font-family: var(--font-display), 'Playfair Display', Georgia, serif`. `--font-display`/`--font-body` are NOT declared in `:root` (D-002).
- Containers (global classes): `.container` (full width, 16 px side padding; at min-width 1024px max-width 1120px and 24 px padding, centered), `.container-narrow` (max-width 480px, centered).
- `pnpm measure:bundle`: prints `js gzip total: N bytes (K KB) over F files` and `woff2 total: ...`.

## Cards (iteration 3)
- Size tokens in `globals.css` `:root`: `--card-w`/`--card-h` = 56px/80px, 72px/104px at `@media (min-width: 768px)`. Everything inside a card scales as `calc(var(--card-w) * k)`; no per-card media query.
- `CardView({card, deck, onClick?, disabled?, dimmed?})` unchanged props/names: `<button aria-label>` when `onClick`, else `<span role="img">`. Class `.card` (carries `min-width/min-height: 44px` for `tap-targets.test.ts`; 8px radius, 1px `--border`, `--shadow`, `--card-face`, display font). Dimmed = opacity .45 + grayscale(.85) (`.dimmed`). Hooks for tests: `data-part="corner"` (x2: `.topLeft`, `.bottomRight` rotated 180deg, both `aria-hidden`), `data-face="court|ace|pip"` on the centre, `data-part="mark"`, `data-part="monogram"` (framed rank, court only). french-52 suits are inline SVG (`SUIT_PATHS` in card-view.tsx); spanish-40 keeps text words in the same chassis (`.spanish`, column centre). `cardLabel` in `cards.ts` is unchanged (still returns the glyph `suit`, used for names and as fallback text for unknown suits only).
- `CardBack({className?})`: `<span aria-hidden>` sized by the tokens, weave pattern from `--card-back` via CSS gradients, no text.
- `Hand` (`hand.tsx` unchanged; CSS only). Phone: `.cards` is `flex-wrap: wrap` with `padding: 34px 0 0 10px`; each `li` has `margin: -34px 0 0 -10px`, so each card overlaps its neighbour by 10px and each row the previous by 34px; visible area per card 46 x 46 minimum (measured 47 x 50). Desktop: `nowrap`, centered, `li { flex: 0 1 auto; min-width: 0 }` (last `li` does not shrink) so cards overlap only when the row does not fit.
- `block()` in `tap-targets.test.ts` takes the first rule whose selector text equals the selector: do not put a comment before a rule it looks up (put it inside the rule).

## Bid bar and buttons (iteration 4)
- `bid-options.ts`: `BidOption {tricks, moveId|null}`, `bidOptions(legalMoves, handSize)`: ascending `0..handSize` (null moveId = no legal bid); `handSize` 0 gives only legal bids; a legal bid outside the range is kept.
- `BidBar({legalMoves, handSize, isDealer, disabled, onBid})` (`game-page.tsx` passes `model.yourHand.length`, `model.dealer === model.you`). Null when no bid in `legalMoves`. Renders a `Tu pedido` prompt (`COPY.bidPrompt`, labels the `role=group`), legal numbers as `<button class="btn-primary">` (plus `btn-disabled` while `disabled`), missing numbers as `<button disabled class="btn-primary btn-disabled forbidden" aria-label="<n>, prohibido">` struck through, and a note (`bidForbidden(list)` for the dealer, `bidUnavailable(list)` otherwise; list joined by `, `). Copy keys: `bidPrompt bidForbidden bidUnavailable bidForbiddenAria` (all take strings). Rendered by `game-page.tsx` and passed to `Table` as the `bidBar` prop, so it sits in the hand region above the hand.
- Global classes in `globals.css` (end of file): `.btn-primary` (filled `--accent`, 1px shadow), `.btn-secondary` (2px `--accent` outline, transparent), `.btn-tertiary` (text, underlined); shared rule gives 44x44 min, 2px transparent border, 8px radius, and `:focus-visible { outline: 3px solid var(--text); outline-offset: 2px }`. Disabled primary (`:disabled` or `.btn-disabled`): `--disabled-bg/--disabled-text`, `--border` border, no shadow, `cursor: not-allowed`.
- Levels assigned so far: primary = bid buttons, `Reintentar` (both places in `game-page.tsx`); secondary = `Planilla`; tertiary = `Saltar`, score-sheet `Cerrar`. `Última baza` is `btn-secondary`, dialog `Cerrar` is `btn-tertiary` (iteration 6). NOT yet assigned: `Nueva partida` links (`game-page.module.css .link`, `game-over.module.css .link`), `Empezar partida` (`.submit`), `Continuar partida`, `Cómo se juega` / its `Cerrar` (`rules-button.tsx`, own CSS). Iterations 6-8.
- `game-page.module.css` no longer has `.button`; `score-sheet.module.css` no longer has `.close`; `bid-bar.module.css` has `.wrap .prompt .bar .forbidden .note`.
- Tests: `bid-options.test.ts`, `bid-bar.test.tsx`; `tap-targets.test.ts` checks the three global classes (the base rule has its comment inside it). `controls()` in `moves`/`animation` tests ignores buttons named `<n>, prohibido`.

## Felt table and seats (iteration 5)
- `seat-layout.ts` (pure): `SeatSlot` = `bottom|left|top|right|top-left|top-right`; `seatSlots(seatCount, you)` -> `Record<seat, SeatSlot>` (you = bottom, rivals clockwise from you, wrapping; lists per FR-1302; beyond 5 rivals the extras share `top`); `playRotationDeg(seat)` = `((seat*37+11) mod 17) - 8`, integer in [-8, 8] (iteration 6 uses it).
- `Seat` (`seat.tsx`, `seat.module.css`): `<li data-seat data-slot data-highlight="true"|absent aria-label>`. Props `{seat, name, isYou, slot, cardCount, bid, tricksWon, isDealer, isTurn, highlighted}`. Children: avatar (`data-avatar` = seat % 6, colours in CSS), name (`Name (vos)`), stack (`data-part="stack"`, `CardBack` at 24x34 via local `--card-w/--card-h`, plus the count; no back at 0 cards), `data-part="indicator"` (`won / bid`, `won / —`), badge spans `Repartidor` / `Turno`. The accessible name is `aria-label` on the li: `COPY.seatAria(...)` = `<name[ (vos)]>, Pedido: n|—, Bazas: m, Cartas: k[, Repartidor][, Turno]`. Seat counts are no longer visible text with labels: tests read the aria-label.
- `Table` DOM (iteration 6): `section.table > h2.handLine, Banner?, div.felt[data-part=felt] > (ul.seats[role=list] with Seat li's, div.center[data-part=center] > (div.trump[data-part=trump] label + CardView + optional `En mano del repartidor`) + (div.pile[data-part=trick-pile] > TrickPile)), then div.handRegion[data-part=hand-region] > (bidBar?, div.hand > (h3.handTitle sr-only `Tu mano`, hand))`. The hand region is the felt's next sibling. `Table` props: `model, toAct, deck, hand?, bidBar?`. The last trick is no longer rendered by `Table`.
- Layout CSS: see D-004. Phone: `.felt` 3-column grid, `.seats` is `display: contents`, rivals auto-place in seat order (max 3 per row), `.center` spans the row at `order: 50`, the `bottom` seat is a compact row bar at `order: 99`. >= 768px: areas `top-left top top-right / left center right / . bottom .`, `border-radius: 160px`, each seat `grid-area` from its `data-slot`.
- Measured at 1280x800 with 6 seats: container x=73, w=1120 (24px padding); felt 1072 wide, human centre x = felt centre x.

## Trick pile, dialog, hand region (iteration 6)
- `TrickPile({plays, seats:{seat,name}[], you, deck})` (`trick-pile.tsx`, server-safe, no state): root `div[data-part=pile]` (relative, size `calc(--card-w*2.6)` x `calc(--card-h*1.5)`, local card size 48x69, 58x84 at >= 768px) with an sr-only `h3` `Baza actual`. Each play: `span[data-part=pile-card][data-play-seat][data-slot][role=img][aria-label="<name>: <card name>"]` (`COPY.playAria`), style `--rot: <playRotationDeg>deg`, absolute, `transform: translate(-50%,-50%) translate(var(--dx),var(--dy)) rotate(var(--rot))`; `--dx/--dy` per `[data-slot]` in `trick-pile.module.css`; inner `span.face[aria-hidden]` wraps the `CardView`. Empty: `span[data-part=pile-empty][role=img][aria-label=Baza actual]` (dashed outline). Iteration 9 animates `[data-part=pile-card]` (it already owns `transform`: animate the individual `translate`/`opacity`, or an inner wrapper such as `.face`).
- `Dialog({open, onClose, opener, labelledBy, children})` (`dialog.tsx`): renders a native `<dialog class=dialog aria-labelledby>` only while `open`; effect calls `el.showModal?.()` (optional so jsdom renders); a tertiary `Cerrar` button (`btn-tertiary`) calls `el.close()` (or, without `close`, restores focus and calls `onClose`); the dialog's `close` event (Escape, `Cerrar`) focuses `opener.current` then calls `onClose`. Owner keeps `open` state and an `opener` ref to its button. No focus trap or Escape code (native).
- `LastTrickDialog({lastTrick, seats, deck})`: fragment of the `Última baza` button (`btn-secondary`, `data-part=last-trick-button`) plus the `Dialog` (heading `Última baza`, `Ganó <name>`, plays list). `game-page.tsx` renders it in `.bar` after `Planilla`, only when `model.lastTrick !== null`.
- Hand region: `.handRegion` in `table.module.css`: phone `position: sticky; bottom: 0; z-index: 5`, `--bg` background, top border and shadow; >= 768px `position: static`, transparent. Sticky works inside `section.table` (region is its last child); `.ready` has no bottom padding on phones so it ends flush with the viewport bottom, 16px at >= 768px.
- Desktop fit: felt padding 10px 40px, row gap 4px, trump card local size 58x84; measured NFR-1301 below.
- Test helper `tests/ui/support/dialog.ts` `stubDialog()` installs `showModal`/`close` stubs on `HTMLDialogElement.prototype` (close fires the `close` event) and returns `{showModal, close, restore}`.
- Measured (iteration 6, headless Chrome): 1280x800, 4 seats, 13 cards (bidding): `scrollHeight` 800 = `innerHeight`, hand one row; 375x667, 3 seats x 17 cards: card visible area >= 48x51, region bottom = viewport bottom at every scroll position; the region is 395px tall there (bid bar 3 rows + 3 hand rows).

## Conventions & invariants (ground rules)
- Nothing under `src/**` or `app/api/**` changes; never edit `*-frozen.md`. `git diff --name-only 73397be..HEAD -- src app/api` must print nothing.
- `app/**` (not api) must not import `app/api/**` or values from `src/**` (`tests/ui/boundaries.test.ts`).
- All Spanish user text in `app/_client/copy.ts` (BR-1306); no `<img>`, no image files, no `url()` to images; no new `dependencies`/`devDependencies` (static-rules test pins the dependency list).
- No `matchMedia`/`innerWidth`/`resize` in `app/_client`; responsiveness is CSS media queries only: `@media (min-width: 768px)` and `@media (min-width: 1024px)` for the container.
- Never weaken behavior assertions in spec 09 tests; update selectors only where markup moves. Use `COPY` for texts.
- Manual checks: look at the real rendering (`FILE_STORE_DIR=/tmp/podrida pnpm dev`); record NOT RUN if unable, never PASS.
- Gate per iteration: criteria + `pnpm typecheck` + `pnpm lint` (zero warnings; `pnpm format` fixes) + `pnpm vitest run --project ui`. Full `pnpm test` in iteration 10.
- Spec 09 card text (rank letter, suit glyph) is no longer a text node of a french card: the glyph is SVG.
- Rebuild from clean (`rm -rf .next`) before measuring.

## Commands
`pnpm install --frozen-lockfile`; `pnpm dev`; `pnpm typecheck`; `pnpm lint`; `pnpm format`; `pnpm test`; `pnpm vitest run --project ui [file]`; `pnpm build`; `pnpm measure:bundle`. Node v26 vs engine 24 warning is harmless.

## Known gaps
- `.container` is used by the game ready view only (`main` carries `container ready`); loading/error/no-access states keep `.page` (720px) until iteration 8; `/` and the score sheet adopt containers in iterations 7/8.
- Page headings do not use `--font-display` yet.
- Literal-text test covers `theme.ts` and `theme-toggle.tsx`; later iterations append their new/rewritten files to `LITERAL_TEXT_FILES` (now also `bid-bar.tsx`, `bid-options.ts`, `seat.tsx`, `table.tsx`, `seat-layout.ts`, `trick-pile.tsx`, `dialog.tsx`, `last-trick-dialog.tsx`). `app/layout.tsx` is not listed (its pre-existing `metadata.title` equals `COPY.title`).
- `tap-targets.test.ts` checks the felt (grid with `repeat(3,`) instead of `.seats` wrapping. Spec 09 tests that count page buttons (`moves`, `animation`, `full-game`, `game-over`) exclude buttons inside `[aria-label="Tema"]` and (iteration 6) the `Última baza` button; trick-card assertions use `COPY.playAria(name, card)`.
- Toggle markup is minimal (iteration 7/8 restyle headers); toggle options still use their own CSS (not `.btn-tertiary`; mixing module and global single-class rules has no guaranteed order).
- The banner and `Mano N de M` line are still in the page flow above the felt, so a banner pushes the hand region down on desktop (iteration 8 makes banner/notice overlays; VC-1308/VC-1353 second half).
- The score sheet still uses an explicit `role="dialog"` (spec 09); BR-1309/VC-1355 "no other role=dialog" is only asserted for the last-trick dialog so far (iterations 7/8).
- On a 375x667 phone the 17-card sticky hand region (bid bar + 3 hand rows) covers 59% of the viewport while bidding.
- Court-card centres are partly covered by neighbours in an overlapped hand (only the left strip shows); acceptable, corners carry rank and suit.
- Contrast tested on hex tokens only; `--shadow` is not a colour pair. Highlight is tested for `--text` on it.
