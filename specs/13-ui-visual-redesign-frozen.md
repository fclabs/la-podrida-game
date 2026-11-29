# Frozen: Spec 13 — UI visual redesign

Source: specs/13-ui-visual-redesign.md (plan + build record: specs/13-ui-visual-redesign-plan.md, specs/13-ui-visual-redesign-plan-artifacts/; review: specs/13-ui-visual-redesign.review.md)
Status: SHIPPED
Frozen: 2026-11-29
PR / commit: https://github.com/fclabs/la-podrida-game/pull/20 — merge commit c8bce4d

## Purpose
The browser UI shipped by spec 09 is correct but looks like a prototype: a flat beige page, a narrow left-biased column on desktop, seats as plain text boxes, small flat cards, one trick card floating at the left, fourteen identical green buttons, a bare new-game page and the system font only. This spec gives the existing UI a card-game identity: a felt table with players seated around it, a central trick pile, larger shadowed cards, a clear action hierarchy, a hint of the forbidden bid, a branded new-game page with a rules dialog, a font pair, light and dark themes with a manual toggle, restyled game-over / error / notice states and card-movement animation. It changes no game rule, API, event semantic or game slot; the UI-only features it adds (theme toggle with its own storage key, two dialogs, the all-numbers bid bar) are listed in §2. It benefits the human player.

## What it does
- **Shell.** `/game/[id]` and its score sheet share one container (centered, max 1120 px, 24 px padding at ≥ 1024 px, 16 px below); `/` uses a centered container of at most 480 px. The table region (seats, trump card, trick pile) sits on a felt surface; the bid bar and hand sit in a hand region below it that banner, notices, dialogs and the last trick never move, and that sticks to the viewport bottom below 768 px.
- **Seats.** At ≥ 768 px seats sit on an oval, human bottom center, rivals clockwise by seat index in the slot lists of `seatSlots`; below 768 px rivals form a grid of ≤ 3 per row and the human is a compact bar above the hand region. The DOM is identical at every width; only CSS changes (BR-1308).
- **Seat card.** Avatar (first letter, 6-colour palette by seat index), name (`(vos)` for the human), face-down stack with card count, `tricksWon / bid` indicator (`/ —` before bidding), `Repartidor` and `Turno` badges; accessible name `<name>, Pedido: n|—, Bazas: m, Cartas: k` plus the badges.
- **Trick pile and trump.** Played cards sit offset toward the seat that played them, rotated by a deterministic angle in [−8°, 8°] from the seat index, each named with the player; an empty pile is a placeholder named `Baza actual`. The trump card sits beside the pile labelled `Triunfo`, plus `En mano del repartidor` when `trumpCardInDealerHand`.
- **Última baza.** With `lastTrick` set, a secondary `Última baza` button next to `Planilla` opens a modal dialog (`Ganó <name>`, the plays, `Cerrar`); the last trick is never in the page flow; without `lastTrick` the button is absent.
- **Hand.** Below 768 px cards wrap, overlapping horizontally and vertically, each keeping a ≥ 44 × 44 px hit area; at ≥ 768 px it is one centered row that overlaps only as needed.
- **Cards.** Faces are 72 × 104 px (56 × 80 px below 768 px), 8 px radius, 1 px border, shadow, rank and suit top-left and rotated 180° bottom-right, one centred large suit mark. J/Q/K (french-52) and S/C/R (spanish-40) show only the centred suit mark and no rank letter in the centre; an A shows one oversized mark. French-52 suits are inline SVG/CSS; spanish-40 keeps its text suits on the same chassis; unknown decks use french-52 faces. Accessible names, `button` semantics and legality dimming are unchanged from spec 09. Face-down cards show a patterned back from theme tokens and no rank or suit.
- **Bid bar.** One button for every number `0..K` (K = hand size; with an empty hand only the legal bids). A number with no legal bid is struck through, disabled, named `<n>, prohibido`. Disabled numbers add a note: `Prohibido pedir <n>: …` when the human is the dealer, `No disponible: <n>.` otherwise (several numbers joined with `, `). With no legal bid move there is no bid bar.
- **Button levels.** Primary (bids, `Nueva partida`, `Empezar partida`, `Reintentar`) filled with accent; secondary (`Planilla`, `Última baza`, `Cómo se juega`, `Continuar partida`) outlined; tertiary (`Saltar`, `Cerrar`, theme options) text. All have a visible focus ring and a ≥ 44 × 44 px target. Primary buttons are disabled in flight with `--disabled-bg` / `--disabled-text`, `not-allowed` cursor, no shadow.
- **Score sheet, game-over, errors.** The score sheet keeps spec 09 content in the shared container with no horizontal page scroll on a phone. Game-over lists `finalRanking` on the felt (ties share a place, place 1 highlighted) with a primary `Nueva partida` link. No-access / game-gone / load-failed / create-failed states are centered panels with unchanged texts, a primary action and `--danger` as the accent. Banner and notices overlay the felt, keep `role="status"` and vanish by spec 09's rules.
- **New-game page.** Inline SVG logo, `La Podrida` wordmark and the tagline above the form on a felt-coloured band; `Cómo se juega` opens the rules dialog; an empty trimmed name disables `Empezar partida` and shows the helper line (hidden while a create is in flight); `Continuar partida` is a secondary link above the form for a valid unfinished slot.
- **Theme.** Light and dark palettes are CSS custom properties in `app/globals.css`; no `data-theme` or `system` follows `prefers-color-scheme`. A `Claro / Oscuro / Sistema` toggle in the header of `/` and `/game/[id]` sets `data-theme` and saves `light|dark|system` under `la-podrida:theme` (`aria-pressed` marks the choice). A missing, invalid or throwing store means `system`; a failed write applies for the page view only. An inline script in `app/layout.tsx` (try/catch, `<html suppressHydrationWarning>`) applies a stored choice before first paint; the toggle first renders `Sistema` and corrects after mount. Felt stays green (darker in dark) and card faces stay light.
- **Fonts (as shipped).** Playfair Display 700 for headings, wordmark and card ranks and Inter variable for body, as `--font-display` / `--font-body` with system fallbacks, loaded with `next/font/local` from latin-only woff2 files in `app/fonts/`. This replaces the spec's `next/font/google` (build-time download emitted every subset and exceeded the 200 KB budget; DECISIONS D-001). No third-party origin is requested at runtime.
- **Motion.** A `card-played` event enters its card from the acting seat's slot (below for the human) in ≤ 400 ms; `trick-won` clears the pile at once; `bid-made` pops the indicator (1 → 1.15 → 1) in ≤ 300 ms; `highlightSeat` shows a ring separate from `Turno`. Reduced motion yields no movement or scaling; `Saltar` stops animations. Animations change only `transform` and `opacity`; event delays (600 ms card, 1200 ms trick) are unchanged.
- **Business rules.**
  - No file under `src/**` or `app/api/**` changes and no request, response, event, view or slot shape changes (BR-1300).
  - The UI never decides legality: a forbidden bid is only a number of `0..K` absent from `legalMoves`, with fixed dealer-restriction copy (BR-1301).
  - Spec 09 invariants hold; the server is the only rules authority (BR-1302). Existing accessible names and roles are unchanged (BR-1303).
  - No new runtime dependency and no image file; logo, suits and avatars are inline SVG or CSS (BR-1304).
  - The theme key is independent of `la-podrida:game` (BR-1305). All new Spanish text lives in `app/_client/copy.ts` (BR-1306).
  - Every control has a ≥ 44 × 44 px hit area (BR-1307). Responsiveness is CSS media queries only, no `matchMedia`, `innerWidth` or `resize` under `app/_client` (BR-1308).
  - Both dialogs are native `<dialog>` opened with `showModal()`; the component restores focus on `close` (BR-1309).

## Public interfaces / data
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

### 6.4 Design tokens (`app/globals.css`)

Defined for light and dark: `--bg`, `--surface`, `--text`, `--muted`, `--border`, `--accent`, `--accent-text`, `--danger`, `--highlight`, `--felt`, `--felt-edge`, `--card-face`, `--card-back`, `--shadow`, `--disabled-bg`, `--disabled-text`, plus the suit colours of spec 09.

## Key decisions
- Seats are placed clockwise by increasing seat index from the human at the bottom: it is a display convention and does not change who acts (A1).
- Layout switches use CSS only and the DOM is identical at every width: markup stays testable in jsdom (BR-1308).
- Native `<dialog>` with `showModal()`: free focus trap and `Escape`, no dialog library (BR-1309).
- The pile just clears on `trick-won` (no fly-to-winner): the display model gets no extra state.
- Face cards carry no centre letter or monogram; the user rejected a framed centre monogram as looking wrong next to number cards.
- Local latin-only fonts instead of `next/font/google` (D-001): meets the 200 KB budget and needs no build-time network.
- The forbidden-bid hint is derived from `legalMoves` and fixed copy, never computed, so the server stays the only rules authority.

## Known limits (still true at freeze)
- Only `french-52` faces appear in normal play: the UI creates default-preset games only; `spanish-40` faces are covered by tests (A2).
- No horizontal page scroll at 375 × 667, 768 × 1024, 1280 × 800 in both themes; at 1280 × 800 with 4 seats and 13 cards no vertical scroll.
- Contrast ≥ 4.5 : 1 for text and card marks, ≥ 3 : 1 for control borders, focus rings and felt edge, in both themes.
- Font files in `.next/static/media/` total ≤ 200 KB; gzip JS under `.next/static/chunks/` grows ≤ 20 KB versus the base commit (command in `docs/development.md` §17).
- Browser support was claimed only for browsers actually checked: VC-1345 (real iOS Safari or Firefox) and NFR-1307 were WAIVED, not passed.
- At 375 × 667 with 6 seats the page is 826 px tall and the human's bid bar sits under the sticky hand region until scrolled (`docs/development.md` §17.10).
- The inline theme script relies on no Content Security Policy being configured (A5).

## Deliberately excluded
- Any change to `src/**`, `app/api/**`, the HTTP contract, event delays or retry policy; preset or deck choice in the UI; Spanish suit iconography.
- Image files, icon fonts, UI libraries, CSS frameworks, new runtime dependencies; sound, drag-and-drop, user avatars; fly-to-winner animation; real-browser automated tests.
