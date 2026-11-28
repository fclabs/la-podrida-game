# DECISIONS

## D-001: Fonts via next/font/local, latin files only  (Iteration 1)
Context: FR-1351 asks for next/font/google. The build reached the host, but next/font/google emits every unicode-range subset file regardless of `subsets` (that only controls preload): 11 woff2 files, 273328 B (266.92 KB) > 200 KB NFR-1304.
Decision: By user decision, use `next/font/local` with only the Playfair Display 700 latin and Inter variable latin woff2 files (taken from the google build output) in `app/fonts/` (fonts only, no images). Total 71748 B (70.07 KB). Departs from FR-1351 wording; BR-1304 allows local.
Rejected: next/font/google (fails NFR-1304); waiving NFR-1304.
Consequences: Latin subset only (covers Spanish accents, A3). Files are committed; no build-time network need. Documentation (iteration 10) must describe local fonts, not the google path.

## D-002: next/font variables are not redeclared in :root  (Iteration 1)
Context: The plan says to define `--font-display`/`--font-body` fallback stacks in globals.css and also use those as next/font `variable` names. Both would set the same property on `<html>` (`:root` vs the generated class, equal specificity), so the winner depends on CSS order.
Decision: Only next/font sets the variables (on `<html>`); the system fallback stack is written after the variable in each `font-family` declaration (`var(--font-body), Inter, system-ui, ...`).
Rejected: declaring the variables in `:root` as well; using different next/font variable names.
Consequences: Consumers must always write the fallback after the variable. The tests do not expect font variables in `:root`.

## D-003: french-52 suits as inline SVG paths, not CSS shapes  (Iteration 3)
Context: FR-1311 allows inline SVG or CSS shapes for the four french suits; no image files, no glyph text.
Decision: One 24x24 SVG `<path fill="currentColor">` per suit in `card-view.tsx` (`SUIT_PATHS`), `aria-hidden`, coloured by the card colour class. Spanish-40 keeps text words.
Rejected: CSS shapes (clip-path/pseudo-elements: heart, club and spade are fiddly and scale poorly inside calc-sized faces); suit glyph text (font-dependent, forbidden by FR-1311).
Consequences: Suits scale with `font-size` (1em box), inherit theme colours; `cardLabel().suit` glyph is no longer rendered for french cards.

## D-004: Oval seat layout as a CSS grid driven by `data-slot`  (Iteration 5)
Context: FR-1302 needs an oval on >= 768px and a 3-per-row grid plus a bottom bar below, with identical DOM at every width (BR-1308), and seat positions chosen by a pure slot map.
Decision: `Seat` renders `data-slot`; the felt is a CSS grid. Phone: 3 equal columns, rivals auto-placed, `.center` full row (order 50), `bottom` seat full row (order 99). Desktop: `grid-template-areas: 'top-left top top-right' / 'left center right' / '. bottom .'`; `seat.module.css` assigns `grid-area` from `[data-slot]`, `table.module.css` owns the areas. `ul.seats` is `display: contents` with `role="list"` so seats are felt grid items. The oval look is a large `border-radius` on the felt.
Rejected: absolute positioning with trigonometry (fragile, needs measured sizes); separate DOM per width (BR-1308).
Consequences: Never write `grid-column: auto` after `grid-area` (it resets the area's column). Slot names must match area names. The current trick (old plays list) sits in the felt centre until iteration 6; the last-trick block stays outside the felt.

## D-005: Pile cards carry the player name on a wrapper, the CardView inside is aria-hidden  (Iteration 6)
Context: FR-1304 wants each pile card's accessible name to include the player's name, while FR-1312/BR-1303 keep `CardView` names unchanged (hand, trump, dialog).
Decision: `TrickPile` wraps each `CardView` in `span[role=img][aria-label="<name>: <card>"]` (`COPY.playAria`) and marks the inner face `aria-hidden`. `CardView` is untouched.
Rejected: a `name` prop on `CardView` (changes a shared component and its contract); prefixing via visually hidden text (not part of the accessible name of a role=img).
Consequences: Tests that looked up a trick card by its bare name use `COPY.playAria(...)`; the empty pile is also a `role=img` named `Baza actual`, so image counts in the pile must exclude it.

## D-006: Overlays live inside the felt; the score sheet is a region, not a dialog  (Iteration 8)
Context: FR-1334/VC-1353 want the banner, notices and the `Mano N de M` line out of the flow before the hand region. VC-1355/BR-1309 say only the two native `<dialog>`s exist and no other element has `role="dialog"`; BR-1303 keeps roles unless the spec says otherwise, and VC-1355 does.
Decision: `Banner`, the hand line and (through a new `Table` prop `notice`) `Notice` render as absolute children of `.felt` (`position: relative`), pointer-events none. The score sheet loses `role="dialog"` (a fixed full-screen `section` with `aria-label`, implicit region) and keeps its behavior; its content sits in the shared `.container`. `Avatar` is exported from `seat.tsx` for the game-over rows.
Rejected: `position: fixed` overlays (cover the header and the sticky hand region on phones); keeping `role="dialog"` on the sheet (contradicts VC-1355); making the sheet a native `<dialog>` (spec lists exactly two dialogs).
Consequences: overlay nodes sit in the felt, so tests count `section.table` children before the hand region. Spec 09 sheet tests look it up by region name / `data-part=score-sheet`, not role dialog.

## D-007: Animation direction follows the seat's logical slot at every width; motion keyed on `highlightSeat`  (Iteration 9)
Context: FR-1360 wants the entry to start from the acting seat's direction, but the phone layout is a 3-per-row grid, not an oval, and `display.ts` must not gain state.
Decision: The offset comes from the pile card's `data-slot` (the same slot map as the oval) at all widths, so on a phone the human's card still enters from below and a `left` seat's from the left. Animation classes are keyed on the existing `highlightSeat` (last pile card of that seat; indicator pop only when the empty-trick, no-lastTrick test identifies a `bid-made`). Keyframes are local to the two CSS modules and run on `.face` and the indicator so the pile card's own `transform` is not animated.
Rejected: measuring seat positions (FR-1360 forbids coordinates); per-breakpoint directions (duplicates CSS for a 400 ms effect); an event-kind field in the display model (BR-1300); global keyframes via `:global()` in `animation` (breaks Prettier).
Consequences: Any future event that highlights a seat with an empty trick and no lastTrick would pop its indicator; none exists today.
