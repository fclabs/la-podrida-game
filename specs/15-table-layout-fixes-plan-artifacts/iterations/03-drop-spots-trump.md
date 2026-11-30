# Iteration 3: UI drop spots and trump position

Commit: see `git log` (message `Spec 15: played cards sit at their seat's drop spot, trump moves to the left quarter`).

## Criteria
- VC-1501 PASS: `pnpm exec vitest run tests/ui` (trick-pile.test.tsx, table.test.tsx): 3 plays, each in the spot whose `data-drop-seat` equals `data-play-seat`.
- VC-1502 PASS: same command: 6-seat trick, 6 distinct spots, one play each.
- VC-1503 PASS: same command: empty trick has the hidden `Baza actual`, no `role="img"`, no spot, no `pile-empty`.
- VC-1505 PASS: same command: table innerHTML equal with `innerWidth` 1280 and 375.
- VC-1507 PASS: same command: slot shows `Triunfo` + `En mano del repartidor`; no trump and nothing dealt: no slot, centre holds only the pile. See D-007 (the `Sin triunfo` label on a dealt no-trump hand is kept).
- VC-1504 / VC-1506 [manual], best effort (Playwright + system Chrome against `pnpm dev -p 3100`, game driven through the UI, measured at the fullest trick): 1280x800 3 and 6 seats, 768x1024 3 and 6 seats, 375x667 3 seats: no overlap among spots, seats, trump; no horizontal scroll; trump centre x 0.251 / 0.252 of felt width and y 0.500 (>=768), phone x 0.149, y 0.61 (3 seats; the 6-seat phone run gave y 0.705 and no overlaps, in an earlier run). No vertical scroll at 1280x800 with 6 seats. Verify stage must still run the official checks.
- NFR-1505: accessible names/roles unchanged (only the placeholder `img` removed).
- `pnpm typecheck`, `pnpm lint`, `pnpm test` PASS (2408 passed, 30 skipped).

## Files
Changed: `app/_client/table.tsx`, `table.module.css`, `trick-pile.tsx`, `trick-pile.module.css`; tests `tests/ui/trick-pile.test.tsx`, `table.test.tsx`, `motion.test.tsx`, `animation.test.tsx`; `CONTEXT.md`, `DECISIONS.md`, this file. Added/deleted: none.
Expectations changed: placeholder test in trick-pile; `pile-empty` check in motion; "only the empty placeholder is an image" in animation.

## Deviations / caveats
- Phone: spots are in the centre band, not in each rival's cell (D-006); phone trump is vertically centred in the band, not the felt.
- One breakpoint only (768 px); fluid `clamp()`; felt side padding is now fluid (16-40 px).
- Trump `Sin triunfo` label kept (D-007).

## For the next iteration
- Attach ring/tag/dim to `.play` (`data-part="pile-card"`, inside `.drop`); `.drop` has the slot position, `.play` has the tilt transform, `.face` the entry animation. Keep marks off `.face` animation and avoid `overflow:hidden` on `.drop`. A tag above/below a card may overlap neighbouring spots (spots are only card-sized); check at 6 seats.
- Test selectors: `[data-part="seat-drop"][data-drop-seat]`, `[data-part="pile-card"][data-play-seat]`.
