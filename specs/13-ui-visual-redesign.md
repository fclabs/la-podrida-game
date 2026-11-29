# Spec 13 — UI visual redesign

Status: READY (review-spec, 4 passes; ledger in `13-ui-visual-redesign.review.md`)
Parent: [`specs/09-ui-frozen.md`](./09-ui-frozen.md) (shipped UI; never edited)
Numbering: this spec uses FR/BR/NFR/VC 1300–1399. Parent requirements it keeps are cited as "per spec 09 FR-9xx".

## 1. Purpose

The browser UI shipped by spec 09 is correct but looks like a prototype: a flat beige page, a narrow left-biased column on desktop, seats as plain text boxes, small flat cards, one trick card floating at the left, fourteen identical green buttons, a bare new-game page and the system font only. This spec gives the existing UI a card-game identity: a felt table with players seated around it, a central trick pile, larger shadowed cards, a clear action hierarchy, a hint of the forbidden bid, a branded new-game page with a rules dialog, a font pair, light and dark themes with a manual toggle, restyled game-over / error / notice states and card-movement animation. It changes no game rule, API, event semantic or game slot; the UI-only features it adds (theme toggle with its own storage key, two dialogs, the all-numbers bid bar) are listed in §2. It benefits the human player.

## 2. Scope

**In**

- Visual and layout redesign of `/` (new game), `/game/[id]` (table, hand, bid bar, banner, notices, game-over, score sheet) and the "no access" / load-error states.
- Table surface, seat arrangement, seat cards with avatar and bid/won indicator, trick pile, trump card, face-down card stacks.
- Card face redesign for `french-52`; matching restyle of the `spanish-40` text faces (same chassis, same text suits).
- Bid bar with all numbers `0..K`, the forbidden-bid hint and a three-level button hierarchy.
- "Última baza" as a dialog opened by a button (no longer in the page flow).
- Hand region below the felt that no other panel can push.
- Logo, tagline and a "Cómo se juega" dialog on `/`; clearer disabled state of `Empezar partida`.
- Fonts via `next/font` (Playfair Display + Inter), self-hosted at build time.
- Light and dark themes: system default plus a manual `Claro / Oscuro / Sistema` toggle persisted in `localStorage`.
- Card-entry and bid-indicator animations that respect `prefers-reduced-motion` and `Saltar`.
- jsdom tests for structure, copy, ARIA and state, and a written manual checklist for look, layout and motion.

**Out**

- Any change to `src/**`, `app/api/**`, the HTTP contract, `PlayerUpdate` / `GameEvent` shapes, event delays (per spec 09 FR-921) or the retry policy.
- Choosing a preset or deck in the UI (the UI still creates default-preset games; spec 09 excluded preset choice). No Spanish suit iconography (oros / copas / espadas / bastos drawn as symbols).
- Image files, icon fonts, UI component libraries, CSS frameworks, or any new runtime dependency other than `next/font` (part of Next.js).
- Sound, card dealing physics, drag-and-drop play, avatars chosen by the user, profile pictures.
- A fly-to-winner animation on `trick-won` (decided: the pile just clears).
- Playwright or any real-browser automated test (visual and layout checks stay manual, as in spec 09).
- Changes to the game-page behavior: adoption, queueing, `Saltar` semantics, retries, slot handling and recovery stay as in spec 09.

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Human player | The person at the keyboard or touchscreen, always seat 0 | Same as spec 09, plus: change the theme, open the rules dialog and the last-trick dialog |
| AI player | Seats 1–5 | None; only rendered |

## 4. Functional requirements

Priorities: **M** Must · **S** Should · **C** Could. All user-visible text is Spanish and lives in `app/_client/copy.ts` (BR-1306).

### 4.1 Page shell and table

- **FR-1300 (M)** Given the game page is open, when it renders, then the table region (seats, trump card, trick pile; not the bid bar or the hand, FR-1307) sits on a **felt surface** (`--felt` background, rounded border, inner shadow) inside a page container centered horizontally.
- **FR-1301 (M)** Given a viewport ≥ 1024 px wide, when `/game/[id]` or its score sheet renders, then both use the same container: centered, `max-width` 1120 px, 24 px side padding. Given a viewport < 1024 px, the container is full width with 16 px side padding. `/` uses a centered container of at most 480 px.
- **FR-1302 (M)** Given a viewport ≥ 768 px, when the table renders, then seats are placed around an oval: the human seat at bottom center, rivals distributed in clockwise order of seat index starting at the human, using the slot list for the number of rivals r = seats − 1: r=1 `top`; r=2 `top-left`, `top-right`; r=3 `left`, `top`, `right`; r=4 `left`, `top-left`, `top-right`, `right`; r=5 `left`, `top-left`, `top`, `top-right`, `right` (seat 1 takes the first slot, the last seat the last). Given a viewport < 768 px, the rivals are shown in a grid of at most 3 per row above the trick pile and the human seat is shown as a compact bar at the bottom edge of the felt, above the hand region. The switch between the two layouts is done in CSS only: the DOM is identical at every width (BR-1308).
- **FR-1303 (M)** Given a seat, when it renders, then it shows: an avatar (circle with the name's first letter and a background from a 6-colour palette picked by seat index), the name (with `(vos)` for the human), a face-down card stack with the card count, a **bid/won indicator** `tricksWon / bid` (`tricksWon / —` before the seat has bid), and badges for dealer (`Repartidor`) and turn (`Turno`). The accessible name of the seat is `<name>, <Pedido: n or —>, <Bazas: m>, <Cartas: k>`, with `Repartidor` / `Turno` appended when applicable.
- **FR-1304 (M)** Given the current trick has 1–6 plays, when the table renders, then each played card is drawn in the central trick pile, offset toward the seat that played it (bottom for the human, top/left/right for rivals per FR-1302) and rotated by a deterministic angle between −8° and +8° computed from the seat index. Each card's accessible name includes the player's name. Given the trick is empty, the pile shows an empty placeholder with the accessible name `Baza actual`.
- **FR-1305 (M)** Given a trump card exists, when the table renders, then it is drawn beside the trick pile, labelled `Triunfo`, with `En mano del repartidor` when `trumpCardInDealerHand` is true (per spec 09 FR-925).
- **FR-1306 (M)** Given `lastTrick` is not null, when the table renders, then a secondary button `Última baza` is shown next to `Planilla` and the last trick is **not** rendered in the page flow. When it is clicked, a modal dialog opens showing `Ganó <name>` and the plays in order, with a `Cerrar` button; `Escape` and `Cerrar` close it and return focus to the button. Given `lastTrick` is null, the button is absent.
- **FR-1307 (M)** Given the table renders, then the human's hand and the bid bar occupy a hand region **below the felt** whose position and height are not changed by the banner, notices, dialogs or the last trick. On viewports < 768 px the hand region sticks to the bottom of the viewport.
- **FR-1308 (M)** Given the hand has more cards than fit in one row, when it renders on a viewport < 768 px, then cards wrap into rows, each card overlaps its neighbour horizontally and each row overlaps the previous one vertically, leaving each card a visible hit area of at least 44 × 44 px (per spec 09 known limits). On viewports ≥ 768 px the hand is a single centered row that overlaps cards only when needed to fit the container.

### 4.2 Cards

- **FR-1310 (M)** Given a card face, when it renders, then it measures 72 × 104 px at ≥ 768 px and 56 × 80 px below, with a 8 px corner radius, a 1 px border, a drop shadow, rank and suit at the top-left and the same pair rotated 180° at the bottom-right, and a centered large suit mark. Rank text uses the display font (FR-1351).
- **FR-1311 (M)** Given a card with rank `J`, `Q` or `K` (french-52) or `S`, `C`, `R` (spanish-40), the centre shows only one large suit mark, horizontally and vertically centred on the face exactly as on the other cards, and no rank letter or number appears in the centre (the rank appears only in the two corner indices, the bottom-right one being the top-left pair rotated 180°); an `A` shows one oversized suit mark. Suits of french-52 are drawn as inline SVG or CSS shapes, not text glyphs. No image file is used.
- **FR-1312 (M)** Given a card's accessible name and `button` semantics, they stay exactly as per spec 09 FR-933/FR-934/FR-915; only the visuals change.
- **FR-1313 (M)** Given a non-legal card in the human's hand during their play turn, when it renders, then it is dimmed (reduced opacity plus desaturation) and not clickable (per spec 09 FR-915).
- **FR-1314 (M)** Given a face-down card (seat card stacks), it shows a patterned back using theme tokens and no rank or suit.
- **FR-1315 (M)** Given a deck other than `french-52` / `spanish-40`, the french-52 faces are used (per spec 09 FR-933).

### 4.3 Actions

- **FR-1320 (M)** Given the human is to bid and the hand has K cards, when the bid bar renders, then it shows one button for **every** number `0..K`. A number with a legal bid move is an enabled button. A number with no legal bid move is rendered struck through, disabled, with the accessible name `<n>, prohibido`. When one or more numbers are disabled and the human is the dealer, a note reads `Prohibido pedir <n>: las apuestas no pueden sumar las bazas de la mano.` (several numbers are listed separated by `, `); when the human is not the dealer, the note reads `No disponible: <n>.` (same listing rule). If K cannot be determined from the hand (empty hand), only the legal bids are shown (per spec 09 FR-914).
- **FR-1321 (M)** Given `legalMoves` contains no bid move, no bid bar is rendered (per spec 09 FR-914); given it contains at least one, the bar is rendered with FR-1320.
- **FR-1322 (M)** Given any button, it belongs to one of three levels: **primary** (bid buttons, `Nueva partida`, `Empezar partida`, `Reintentar`) with a filled accent background; **secondary** (`Planilla`, `Última baza`, `Cómo se juega`, `Continuar partida`) with an outlined style; **tertiary** (`Saltar`, `Cerrar`, theme toggle options) as text buttons. All have a visible focus ring and a minimum 44 × 44 px target.
- **FR-1323 (M)** Given a bid or play is in flight or awaiting retry, then the primary buttons are disabled with the disabled style of FR-1333 (per spec 09 FR-913).

### 4.4 Score sheet, game-over and states

- **FR-1330 (M)** Given the score sheet is open, then it uses the page container of FR-1301, themed with the active theme tokens, with the same rows, columns, totals and live statuses as per spec 09 FR-927/FR-928. A phone shows it without horizontal page scroll.
- **FR-1331 (M)** Given the game is over, when the game-over screen renders, then it shows `finalRanking` as an ordered list on the felt: place, avatar, name and total, tied seats sharing the same place number, every seat of place 1 highlighted, and a primary `Nueva partida` link (per spec 09 FR-926 content).
- **FR-1332 (M)** Given the "no access" / game-gone / load-failed / create-failed states, when they render, then each is a centered panel with a title-weight message, a primary action (`Nueva partida` or `Reintentar` as per spec 09 FR-907/FR-908) and the error colour `--danger` used for the message accent. The texts are unchanged.
- **FR-1333 (M)** Given a disabled primary button, it renders with `--disabled-bg` / `--disabled-text`, a `not-allowed` cursor and no shadow, clearly distinguishable from an enabled button without relying on opacity alone.
- **FR-1334 (M)** Given a notice (per spec 09 FR-918/FR-919) or the hand-completed banner, when it shows, then it overlays the felt without moving the hand region (FR-1307), keeps `role="status"`, and vanishes under the same rules as spec 09.

### 4.5 New-game page

- **FR-1340 (M)** Given `/` renders, then it shows a logo (inline SVG mark plus the wordmark `La Podrida` in the display font) and the tagline `El juego de cartas donde cada baza cuenta.` above the form, on the page background with a felt-coloured band behind the logo.
- **FR-1341 (M)** Given `/` renders, then a secondary button `Cómo se juega` opens a modal dialog with the copy of §6.3; `Escape` and `Cerrar` close it and return focus to the button.
- **FR-1342 (M)** Given the trimmed name is empty, when `/` renders, then `Empezar partida` is disabled (per spec 09 FR-900) and a helper line `Escribí tu nombre para empezar.` is visible under the name field. Given a create is in flight, the button is disabled and the helper line is not shown.
- **FR-1343 (M)** Given a valid unfinished slot, `Continuar partida` appears as a secondary-looking link above the form (per spec 09 FR-901 content), and `Empezar partida` remains the only primary button.

### 4.6 Theme

- **FR-1350 (M)** Given the document root has no `data-theme` or `data-theme="system"`, then the colours follow `prefers-color-scheme`. Given `data-theme="light"` or `"dark"`, that palette is used regardless of the system setting. Both palettes are defined as CSS custom properties in `app/globals.css`.
- **FR-1351 (M)** Given the pages render, then headings, the wordmark and card ranks use **Playfair Display** and all other text uses **Inter**, both loaded with `next/font/google` (latin subset, `display: swap`, self-hosted from the app's origin), each with a system fallback stack. Allowed files: Playfair Display weight 700 and Inter variable, normal style only. They are exposed as CSS variables `--font-display` and `--font-body`, which replace `--font` in `app/globals.css`. No request goes to a third-party origin at runtime.
- **FR-1352 (M)** Given either theme, the felt stays green (a darker green in dark theme) and card faces stay light, with suit colours keeping the contrast of NFR-1302.
- **FR-1353 (M)** Given a theme toggle with options `Claro`, `Oscuro`, `Sistema` is shown in the header of `/` and `/game/[id]`, when the player picks an option, then `data-theme` on the document root changes immediately and the choice is saved in `localStorage` under `la-podrida:theme` as `light`, `dark` or `system`. The pressed option is marked with `aria-pressed="true"`.
- **FR-1354 (M)** Given `la-podrida:theme` is missing, unreadable, not one of the three values or `localStorage` throws, then the theme is `system` and no error is shown. Given a write fails, the choice applies for the current page view only.
- **FR-1355 (S)** Given a stored `light` or `dark` choice, when a page loads, then the chosen palette is applied before first paint, with no visible flash of the other palette. Mechanism: a small inline script in `app/layout.tsx` sets `data-theme` on `<html>` from `la-podrida:theme` (inside try/catch), and `<html>` carries `suppressHydrationWarning`. The toggle reads the stored value after mount, so its first render is `Sistema` pressed and it then corrects.

### 4.7 Motion

- **FR-1360 (M)** Given a queued `card-played` event plays, then the new card enters the trick pile with a CSS animation (translate and opacity) that starts from the direction of the acting seat's slot (FR-1302; from below for the human seat) and lasts at most 400 ms, within the existing 600 ms event delay (per spec 09 FR-921; delays unchanged). No coordinates are measured.
- **FR-1361 (M)** Given a `trick-won` event plays, then the pile clears at once with no motion, as in spec 09 (decided: no fly-to-winner; the display model is not given extra state).
- **FR-1362 (S)** Given a `bid-made` event plays, then the acting seat's indicator pops (scale 1 → 1.15 → 1) in at most 300 ms.
- **FR-1363 (M)** Given the user prefers reduced motion (`prefers-reduced-motion: reduce`), then FR-1360–FR-1362 produce no movement or scaling; the end state appears at once.
- **FR-1364 (M)** Given `Saltar` is used, then running animations stop and the adopted view is shown at once (per spec 09 FR-923).
- **FR-1365 (M)** Given `highlightSeat` is set while an event plays (per spec 09 FR-925, Should), then that seat card shows a visible ring (the highlight), separate from the `Turno` badge, which stays hidden while events play (per spec 09 FR-937).

## 5. Business rules

- **BR-1300 No game-logic or contract change.** No file under `src/**` or `app/api/**` changes; no request, response, event, view or slot shape changes; `display.ts` delays and queue behavior are unchanged. The only new persisted state is the theme key (BR-1305). *Rationale:* spec 09 froze the behavior and its tests. *Exceptions:* none.
- **BR-1301 The UI does not decide legality.** The forbidden-bid hint is derived only from the absence of a number in `0..K` from the server's `legalMoves`; K is the length of `yourHand`. The UI never computes which bid is forbidden; the only reason it states is the fixed dealer-restriction copy of FR-1320, shown only when the human is the dealer. *Exceptions:* none.
- **BR-1302 Spec 09 invariants hold.** The server is the only rules authority; `app/` outside `app/api/` does not import `app/api/**` or values from `src/**`; each action applies at most once; the adopted version never decreases; the seat token is never rendered or logged; the UI renders only what an adopted update or queued event contains.
- **BR-1303 Accessible names and roles keep their meaning.** Existing accessible names of cards (per spec 09 FR-934), buttons and status regions are unchanged unless this spec states a new one (FR-1303, FR-1320).
- **BR-1304 No new runtime dependencies and no image files.** `next/font` (`next/font/google`, or `next/font/local` per A4) is the only addition and is built into Next.js. Logo, suits and avatars are inline SVG or CSS.
- **BR-1305 Theme storage is separate from the game slot.** `la-podrida:theme` is independent of `la-podrida:game`; clearing either never changes the other. The slot rules of spec 09 FR-930/FR-931 are untouched.
- **BR-1306 One copy file.** All new Spanish text is added to `app/_client/copy.ts`; components do not contain literals.
- **BR-1307 Minimum target size.** Every interactive control has a visible hit area ≥ 44 × 44 px, including overlapped cards (FR-1308).
- **BR-1308 CSS-only responsiveness.** Layout changes between widths use CSS media queries only; no component reads `matchMedia`, `innerWidth` or `resize`, so the DOM is the same at every width. *Rationale:* identical markup, testable in jsdom.
- **BR-1309 Native dialogs.** Both dialogs (FR-1306, FR-1341) use the native `<dialog>` element opened with `showModal()`, which provides the focus trap and `Escape`. The component itself restores focus to the opening button in the dialog's `close` event. jsdom tests stub `showModal` / `close` where jsdom lacks them and do not test `Escape` or the focus trap (VC-1356 covers them manually).

## 6. Data and interfaces

### 6.1 Touched, unchanged contracts

`PlayerUpdate`, `PlayerView`, `GameEvent`, `LegalMove`, `GameSlot` and the HTTP API are used as per spec 09 and are not changed.

### 6.2 New or changed client modules (`app/_client/`)

Names may change in the plan; the behavior may not. Pure modules have no React.

```ts
// bid-options.ts — FR-1320, BR-1301
export interface BidOption { tricks: number; moveId: string | null } // null = no legal move
export function bidOptions(legalMoves: LegalMove[], handSize: number): BidOption[];
// ascending; one entry per 0..handSize; if handSize === 0, only the legal bids

// seat-layout.ts — FR-1302, FR-1304
export type SeatSlot = 'bottom' | 'left' | 'top' | 'right' | 'top-left' | 'top-right';
export function seatSlots(seatCount: number, you: number): Record<number, SeatSlot>;
export function playRotationDeg(seat: number): number; // deterministic, in [-8, 8]

// theme.ts — FR-1350–FR-1355, BR-1305
export type ThemeChoice = 'light' | 'dark' | 'system';
export const THEME_KEY = 'la-podrida:theme';
export function readTheme(storage: Pick<Storage, 'getItem'> | null): ThemeChoice; // 'system' on any failure
export function writeTheme(storage: Pick<Storage, 'setItem'> | null, t: ThemeChoice): boolean;
```

New components: `logo`, `seat` (avatar, stack, indicator, badges), `trick-pile`, `card-back`, `last-trick-dialog`, `rules-dialog`, `theme-toggle`; the dialogs wrap the native `<dialog>` (BR-1309). Changed: `table`, `hand`, `bid-bar`, `card-view`, `banner`, `notice`, `game-over`, `game-page`, `new-game-page`, `score-sheet`, `app/layout.tsx`, `app/globals.css`, `copy.ts`.

### 6.3 New copy

| Key | Text |
|---|---|
| tagline | `El juego de cartas donde cada baza cuenta.` |
| rulesButton | `Cómo se juega` |
| nameHelper | `Escribí tu nombre para empezar.` |
| lastTrickButton | `Última baza` |
| bidForbidden(n) | `Prohibido pedir <n>: las apuestas no pueden sumar las bazas de la mano.` |
| bidUnavailable(n) | `No disponible: <n>.` (shown instead of `bidForbidden` when the human is not the dealer) |
| bidForbiddenAria(n) | `<n>, prohibido` |
| theme | `Tema`; options `Claro`, `Oscuro`, `Sistema` |
| rules dialog title | `Cómo se juega` |
| rules body | 1. `Se reparten cartas y se da vuelta una: su palo es el triunfo.` 2. `Cada jugador pide cuántas bazas cree que va a ganar, empezando por el de al lado del repartidor. El repartidor pide último.` 3. `El repartidor no puede pedir un número que haga que los pedidos sumen exactamente las bazas de la mano: así siempre alguien se pasa. Ese número aparece tachado.` 4. `Hay que seguir el palo; si no tenés, jugás triunfo, y si no, cualquier carta. Gana la baza la carta más alta del palo o el triunfo más alto.` 5. `Cumplir exactamente tu pedido suma puntos; la Planilla muestra cada mano.` |

### 6.4 Design tokens (`app/globals.css`)

Defined for light and dark: `--bg`, `--surface`, `--text`, `--muted`, `--border`, `--accent`, `--accent-text`, `--danger`, `--highlight`, `--felt`, `--felt-edge`, `--card-face`, `--card-back`, `--shadow`, `--disabled-bg`, `--disabled-text`, plus the suit colours of spec 09. Exact values are chosen in the plan and must satisfy NFR-1302.

## 7. Non-functional requirements

- **NFR-1300 No horizontal page scroll** at 375 × 667, 768 × 1024 and 1280 × 800, for the worst cases of spec 09 (6 seats × 8 cards, 3 seats × 17 cards, 29-row score sheet), in both themes. Measured in the browser console with `document.documentElement.scrollWidth <= window.innerWidth` → `true`. The worst cases are reached with games created by `POST /api/games` with `aiCount` 5 and 2 and advanced (using `Saltar` and the legal moves) to the hand with that card count.
- **NFR-1301 One-screen table on desktop:** at 1280 × 800, with 4 seats and 13 cards, the seats, trick pile, bid bar and hand are all visible without vertical page scroll (`document.documentElement.scrollHeight <= window.innerHeight` → `true`).
- **NFR-1302 Contrast:** text and card rank/suit marks ≥ 4.5 : 1 against their background; borders of controls, focus rings and the felt-vs-surface edge ≥ 3 : 1, in both themes. Disabled controls are excluded from the contrast minimum but must satisfy FR-1333.
- **NFR-1303 Target size:** every interactive control ≥ 44 × 44 px visible hit area (BR-1307).
- **NFR-1304 Font weight:** the woff2 files in `.next/static/media/` after `pnpm build` total ≤ 200 KB.
- **NFR-1305 Bundle:** the sum of the gzip sizes of the JS files under `.next/static/chunks/` after `pnpm build` grows by ≤ 20 KB versus the same sum on the commit the feature branch is cut from (`BASE`, recorded by the first plan iteration); one documented command computes the sum and is run unchanged on both commits (recorded in `docs/development.md` §17).
- **NFR-1306 Motion:** animations change only `transform` and `opacity`; none lasts more than the limits of FR-1360–FR-1362.
- **NFR-1307 Browsers:** latest two of Chrome, Edge, Firefox and Safari incl. iOS (per spec 09 known limits).

## 8. Verification criteria

Automated = jsdom tests in `tests/ui`. Manual = checklist in `docs/development.md` §17 (to be extended), run at 375 × 667, 768 × 1024, 1280 × 800, in light and dark.

### Layout and table

- VC-1300 (auto): rendering a game with 4 seats puts seats, trump and trick pile inside an element carrying the felt class, and the bid bar and the hand region outside it → both asserted.
- VC-1301 (manual): at 1280 × 800 the table container is centered with equal left/right margins and the score sheet has the same container width → measured within 2 px.
- VC-1302 (manual): with 6 seats at 1280 × 800 the human is bottom center and seat 1 is on the left, the last seat on the right; at 375 px rivals show ≤ 3 per row and the human bar sits at the bottom edge of the felt, above the hand region.
- VC-1303 (auto): `seatSlots(n, 0)` for n = 2..6 returns the human as `bottom` and the rivals, in seat order, exactly the slot lists of FR-1302 (n=2: `top`; n=3: `top-left`, `top-right`; n=4: `left`, `top`, `right`; n=5: `left`, `top-left`, `top-right`, `right`; n=6: `left`, `top-left`, `top`, `top-right`, `right`); for `you` ≠ 0 the rivals follow seat order clockwise from `you`, wrapping around.
- VC-1304 (auto): a seat renders `tricksWon / bid` as `1 / 12` and `0 / —` before a bid, and its accessible name equals `Fede (vos), Pedido: 3, Bazas: 0, Cartas: 12` plus `Repartidor`/`Turno` when applicable.
- VC-1305 (auto): a trick with 4 plays renders 4 cards in the pile, each with the player's name in its accessible name; an empty trick renders the placeholder named `Baza actual`.
- VC-1306 (auto): `playRotationDeg(seat)` is the same on repeated calls and within [−8, 8] for seats 0–5 → true.
- VC-1307 (auto): with `lastTrick` set, `Última baza` is present and the last trick is not in the page flow; clicking calls `showModal` on a `<dialog>` containing `Ganó <name>` and the plays; `Cerrar` calls `close` and, on the `close` event, focus is on `Última baza`. With `lastTrick` null the button is absent.
- VC-1308 (auto): showing a banner and a notice does not change the DOM position of the hand region relative to the table (it stays after the felt) and both keep `role="status"`.
- VC-1309 (manual): at 375 × 667 with 3 seats × 17 cards every card's visible area measures ≥ 44 × 44 px and the hand region is stuck to the viewport bottom while scrolling.
- VC-1310 (manual): at 1280 × 800 with 4 seats × 13 cards nothing needs a vertical scroll (NFR-1301); the hand is one row.

### Cards

- VC-1311 (auto): a card renders its rank and suit twice (top-left and rotated bottom-right) and its accessible name is unchanged from spec 09 (`As de picas`, `Rey de corazones`, and for spanish-40 `Sota de oros`) → names match.
- VC-1312 (auto): for J/Q/K (and S/C/R) the centre of the face holds exactly one suit mark and no rank text (same centre structure as a number card), for A a single oversized mark, and french-52 suits render as SVG/CSS with no `<img>` and no suit glyph text.
- VC-1313 (auto): an unknown deck id renders french-52 faces; a legal card in the human's hand is a clickable `<button>` and a non-legal one is dimmed and not clickable.
- VC-1314 (auto): a face-down card shows no rank or suit text.
- VC-1315 (manual): at 1280 px cards measure 72 × 104 px and at 375 px 56 × 80 px, with a visible shadow, in both themes; on a J, Q and K of every suit the centre suit mark's centre is within 1 px of the face's centre and no rank letter shows in the centre.

### Actions

- VC-1316 (auto): `bidOptions` with `legalMoves` for bids 0, 1, 3 and `handSize` 3 → options for 0..3 with `moveId` null for 2 only.
- VC-1317 (auto): `bidOptions` with no `yourHand` (`handSize` 0) and legal bids 0 and 1 → only those two options.
- VC-1318 (auto): with the human as dealer, the bid bar renders disabled, struck-through `2` with accessible name `2, prohibido` and the note `Prohibido pedir 2: las apuestas no pueden sumar las bazas de la mano.`; two forbidden numbers produce a note listing both; none forbidden → no note; with the human not the dealer and `2` missing, the note is `No disponible: 2.`.
- VC-1319 (auto): when `legalMoves` has no bid move (for example only card plays, or empty), no bid bar is in the DOM, including when `yourHand` is non-empty.
- VC-1320 (auto): primary, secondary and tertiary buttons carry distinct level classes; `Planilla` and `Última baza` are secondary, `Saltar` and `Cerrar` are tertiary, bid buttons are primary.
- VC-1321 (auto): while a move is in flight every primary button is disabled and carries the disabled style class.
- VC-1322 (manual): bid buttons, `Planilla` and `Saltar` are distinguishable at a glance on both themes, and every control shows a visible focus ring.

### Score sheet, game-over, states

- VC-1323 (auto): the score sheet renders the same rows, columns, totals and statuses as before for a finished and for a mid-hand game.
- VC-1324 (auto): a finished game with places 1, 1, 3 renders two seats highlighted as place 1, one as place 3, and a `Nueva partida` link.
- VC-1325 (auto): the "no access", game-gone and load-failed states render their unchanged texts with their unchanged actions in a centered panel.
- VC-1326 (auto): a notice keeps `role="status"`, shows its text and disappears after 4 s (fake timers).
- VC-1327 (manual): the game-over screen and the error panels look consistent with the table in both themes at the three viewport sizes; the score sheet has no horizontal page scroll at 375 px with 29 rows.

### New-game page

- VC-1328 (auto): `/` renders the wordmark, the tagline `El juego de cartas donde cada baza cuenta.` and a `Cómo se juega` button; clicking calls `showModal` on a `<dialog>` with the five rule paragraphs of §6.3; `Cerrar` calls `close` and, on the `close` event, focus is on `Cómo se juega`.
- VC-1329 (auto): with an empty trimmed name, `Empezar partida` is disabled and `Escribí tu nombre para empezar.` is shown; typing a name enables it and hides the helper; a create in flight disables it and hides the helper.
- VC-1330 (auto): with a valid unfinished slot, `Continuar partida` is shown as secondary and `Empezar partida` is the only primary button; without a slot, `Continuar partida` is absent.

### Theme and fonts

- VC-1331 (auto): clicking `Oscuro` sets `data-theme="dark"`, writes `dark` under `la-podrida:theme` and marks `Oscuro` `aria-pressed="true"`; `Claro` and `Sistema` behave the same with their values.
- VC-1332 (auto): `readTheme` returns `system` for a missing key, for `"blue"`, for `""`, and when `getItem` throws; a failing `setItem` leaves the attribute applied and shows no error.
- VC-1333 (auto): the theme key and the slot key are independent: clearing the slot leaves the theme and the reverse.
- VC-1334 (manual): with the OS in dark mode and `Sistema` selected, the page is dark; selecting `Claro` makes it light at once; reloading keeps the choice without a visible flash of the other theme (FR-1355).
- VC-1335 (manual): in dark theme the felt is a darker green and the card faces stay light.
- VC-1336 (manual): headings, wordmark and card ranks render in Playfair Display and body text in Inter; the browser's network panel shows font files only from the app's origin and the total is ≤ 200 KB (NFR-1304).
- VC-1337 (manual): contrast check (devtools or an accessibility tool) of body text, card marks, controls and focus rings in both themes meets NFR-1302.

### Motion

- VC-1338 (auto): applying a `card-played` event keeps the 600 ms delay and a `trick-won` event the 1200 ms delay from spec 09 (existing `eventDelayMs` tests still pass).
- VC-1339 (auto): after `Saltar`, no element has an animation class and the adopted view is shown at once; after a `trick-won` event the pile is empty and carries no animation class.
- VC-1340 (manual): in a real game a played card enters the pile from its seat's direction in ≤ 400 ms, the bid indicator pops in ≤ 300 ms, and a won trick clears with no motion; the animation CSS changes only transform and opacity.
- VC-1341 (manual): with the OS set to reduce motion, none of the above moves or scales; end states appear at once.

### Whole-feature and regression

- VC-1342 (auto): the full spec 09 UI test suite, with test selectors updated only where this spec changes markup, passes; no file under `src/**` or `app/api/**` is modified (`git diff --name-only` is empty for them).
- VC-1343 (auto): a static check finds no `<img>`, no `url(` to an image file in `app/**/*.css` and no new entry under `dependencies` in `package.json`.
- VC-1344 (manual): a complete default-preset game (4 players) is played in Chrome at 1280 × 800, and at 375 × 667 in the Chrome device emulator, in light and dark; the console checks of NFR-1300 and NFR-1301 return `true` at every viewport of the checklist, including the worst-case games of NFR-1300; after `pnpm build` the totals of NFR-1304 and NFR-1305 are within their limits.
- VC-1345 (manual): the manual checklist in `docs/development.md` §17 is executed on one real iOS Safari or Firefox device and the result recorded, or recorded as `WAIVED` with the reason (NFR-1307 is only claimed for the browsers actually checked).
- VC-1346 (auto): a table with a trump card renders `Triunfo` and the card; with `trumpCardInDealerHand` true it also renders `En mano del repartidor`, and with it false it does not.
- VC-1347 (auto): while an event plays with `highlightSeat` = 2, seat 2 carries the highlight ring class and no seat shows the `Turno` badge; once the queue is empty the highlight is gone and the acting seat shows `Turno`.
- VC-1348 (auto): a static test finds no string literal of user-visible Spanish text in the new component files that is absent from `copy.ts` (BR-1306), and no use of `matchMedia`, `innerWidth` or a `resize` listener under `app/_client` (BR-1308).
- VC-1349 (auto): a static test parses `app/globals.css` and asserts both palettes define every token of §6.4 and that `--disabled-bg` / `--disabled-text` differ from `--accent` / `--accent-text` in both palettes.
- VC-1350 (auto): a static test computes the contrast ratio of each text/background and mark/background token pair of §6.4 from `app/globals.css` in both palettes and asserts ≥ 4.5 : 1 for text and card marks and ≥ 3 : 1 for control borders and focus rings (NFR-1302).
- VC-1351 (auto): `app/layout.tsx` renders an inline script that sets `data-theme` from `la-podrida:theme` inside try/catch and `<html>` has `suppressHydrationWarning`; executing the script with a stored `dark` sets `data-theme="dark"`, and with a throwing `localStorage` leaves `data-theme` unset.
- VC-1352 (auto): the theme toggle is present on both `/` and `/game/[id]`; with the slot's page loaded, the toggle's `aria-pressed` first shows `Sistema` and then the stored choice after mount.
- VC-1353 (auto): with `lastTrick` set and a dialog open, the hand region stays after the felt in DOM order; opening a banner or notice does not add a node before the hand region inside the flow container (they are overlays) (FR-1307, FR-1334).
- VC-1355 (auto): both dialogs (last trick, rules) render as a native `<dialog>` element and open through `showModal()`; no other element is given `role="dialog"` (BR-1309).
- VC-1356 (manual): in a real browser, with either dialog open, `Escape` closes it, `Tab` stays inside it, and focus returns to the button that opened it.
- VC-1354 (auto): the container class of `/game/[id]` and of the score sheet is the same shared class and `/` uses the narrow container class; the CSS defines `max-width` 1120 px with 24 px padding at ≥ 1024 px and 16 px padding below (FR-1301).

## 9. Open questions

None.

## 10. Assumptions

- A1. Seats are placed clockwise by increasing seat index starting from the human at the bottom. The rules docs describe both turn directions by version; the layout is a display convention and does not change who acts.
- A2. The default preset is the only one the UI creates, so only `french-52` faces are visible in normal play; `spanish-40` is covered by tests only.
- A3. Playfair Display and Inter cover Spanish accents in their latin subset.
- A4. `next/font/google` downloads fonts at build time, so `pnpm build` in CI and on Vercel needs network access to the font host. If it does not, the plan falls back to `next/font/local` with the same two font files committed to the repo, which this spec allows (font files only, not images; NFR-1304 still applies).
- A5. No Content Security Policy is configured (`vercel.json`, `next.config.ts`), so the inline script of FR-1355 is allowed.
- A6. The rules copy of §6.3 is a short summary and does not state scoring numbers, because they vary by preset.
- A7. 22-hand games with up to 6 seats are the worst case for the table; dialogs are not shown during the opening animation.
