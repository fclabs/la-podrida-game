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
