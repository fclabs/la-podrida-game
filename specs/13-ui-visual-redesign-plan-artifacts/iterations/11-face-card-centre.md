# Iteration 11: Face-card centre fix

Commit: message `Phase 13: centre the suit mark on face cards, drop the centre letter`; SHA reported by the implementer.

Problem: J/Q/K (and S/C/R of spanish-40) drew a framed letter in the centre and pushed the suit mark right (court `padding-left`). Decision (user): no centre letter; face cards share the number-card centre; one large suit mark truly centred.

## Criteria
- VC-1311/1312/1313/1314: `pnpm vitest run --project ui tests/ui/card-faces.test.tsx` -> 16 passed. PASS. Centre (`data-part="centre"`) of J/Q/K french and S/C/R spanish holds exactly one `data-part="mark"` and no rank text; corners still two with rank+suit; names unchanged; A one oversized mark; no `img`.
- `pnpm typecheck && pnpm lint && pnpm vitest run --project ui` -> exit 0, 37 files / 430 passed. `pnpm format` clean. `pnpm test` -> 138 files passed, 1 skipped; 2261 passed, 30 skipped. PASS.
- VC-1315 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137` (only that PID killed afterwards), headless Chrome over CDP, 1280x800 and 375x667, light and dark (`data-theme` + `la-podrida:theme`). A game was created with `POST /api/games` (`aiCount 2, humanName`) but its hand could not be controlled, so the cards were rendered with the real `CardView` and CSS on a throwaway route `app/zz-scratch` (deleted, not committed): J, Q, K, A, 7 of every french suit and S, C, R of every spanish suit (32 cards). Measured centre of the mark vs centre of the face: max offset 0.008 px in all four configurations (limit 1 px); centre text empty for all french cards; spanish centre text is only the suit word; sizes 72 x 104 at 1280 and 56 x 80 at 375 for all 32 cards. Screenshot of Q of spades (1280 light): corner Q+spade top-left, same pair rotated bottom-right, one large spade centred, no letter. Screenshot of the 375 dark sheet: all face cards look like the number cards. Spanish S/C/R: PASS (same measurements).
- `git diff --name-only 73397be..HEAD -- src app/api` -> empty. PASS.

## Files
Changed: `app/_client/card-view.tsx`, `card-view.module.css` (monogram element/CSS, court padding and `.centre` gap removed; court uses `.mark` size), `tests/ui/card-faces.test.tsx`, `docs/development.md` (card paragraph), `CONTEXT.md`, spec `13-ui-visual-redesign.md` and its `.review.md` (amended earlier by the orchestrator, committed here), this file.

## Deviations
- No `copy.ts` change (no copy was involved). No DECISIONS entry (straight application of FR-1311).
- Throwaway scratch route used for J/Q/K coverage as the brief allowed.

## Gotchas
- On spanish cards at 375 px the centre suit word can sit close to the bottom-right corner on the longest names (`espadas`, `bastos`); unchanged behaviour of the number-card chassis, not part of this fix.
