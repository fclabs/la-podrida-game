# Iteration 3: Cards

Commit: message `Phase 13: redesigned card faces, card back and overlapping hand`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1311: `pnpm vitest run --project ui tests/ui/card-faces.test.tsx` -> rank+suit twice (two `data-part="corner"`, aria-hidden), names `As de picas`, `Rey de corazones`, `Sota de oros` unchanged. PASS (16 tests in file).
- VC-1312: same file -> J/Q/K (and S/C/R) have a framed monogram, A one mark and no monogram, french suits are svg, no `img`, no glyph text (`[♠♥♦♣]`). PASS.
- VC-1313: same file -> unknown deck renders french faces; legal card is a clickable `<button>` (click calls onPlay), non-legal is `role=img`, dimmed, no button. PASS.
- VC-1314: same file -> `CardBack` textContent empty, no svg/img. PASS.
- VC-1315 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137`, headless Chrome 158 over CDP (`Emulation.setDeviceMetricsOverride`, `localStorage` slot + `la-podrida:theme`), game from `POST /api/games` `aiCount: 2` (hand 0 = 17 cards). `getBoundingClientRect` of hand card: 1280x800 light and dark 72 x 104; 375x667 light and dark 56 x 80; computed `border-radius` 8px; `box-shadow` `rgba(0,0,0,.28) 0 2px 6px` (light) and `rgba(0,0,0,.7) 0 2px 8px` (dark). Screenshots of 375 light/dark and 1280 dark inspected (shadow and rank/suit/monogram visible, page width unchanged). Not inspected visually: 1280 light.
- VC-1309 (manual, partial) PASS. Same setup at 375x667, 17-card hand (3 rows). Method: for each card, hit-test every pixel of its rect with `document.elementFromPoint` and take the bounding box of the pixels that resolve to the card: minimum over all 17 cards 47 x 50 px (light and dark). `scrollWidth` 375 = `innerWidth`. Sticky hand region and the 29-card worst cases are iteration 6. At 1280 the 17 cards overlap to fit one row (min visible width 40 px, not a criterion).
- `pnpm typecheck` exit 0; `pnpm lint` exit 0 (zero warnings); `pnpm vitest run --project ui` -> 27 files, 353 passed (incl. `tap-targets.test.ts`, `table.test.tsx`, `cards.test.ts`, `static-rules.test.ts`). PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `app/_client/card-back.tsx`, `card-back.module.css`, `tests/ui/card-faces.test.tsx`, `iterations/03-cards.md`.
Changed: `app/_client/card-view.tsx`, `card-view.module.css`, `hand.module.css`, `app/globals.css` (size tokens), `tests/ui/static-rules.test.ts` (literal list: card-view, card-back, hand), `CONTEXT.md`, `DECISIONS.md`.
Deleted: none.

## Deviations
- `hand.tsx`, `cards.ts`, `copy.ts`, `cards.test.ts`, `table.test.tsx`, `tap-targets.test.ts` needed no change (names, props and selectors intact); `hand.tsx` is only added to the literal-text list.
- New decision D-003 (inline SVG suits).

## Gotchas
- `tap-targets.test.ts` `block()` treats a comment placed before a rule as part of its selector text, so lookup fails; keep comments inside the rule. A media-query rule with the same selector placed first would also be picked up.
- Overlap uses negative `margin` on `li` cancelled by container padding; flex-wrap sizes items by their outer (margin-included) width, so 7 cards fit per row at 375 px.
- The large screenshot cards need `data-*` hooks in tests because CSS-module class names are not stable.

## For the next iteration
- Use `CardBack` for seat stacks (size via tokens; wrap it and scale with `transform` or override width/height in the parent, with `className`).
- `CardView` is 72x104 / 56x80 everywhere, including trick pile and trump card; iteration 5-6 may need smaller wrappers (use `transform: scale` or accept the size).
- The hand region (iteration 6) must keep `Hand`'s `ul` as the direct container; its overlap relies on `.cards` padding.
