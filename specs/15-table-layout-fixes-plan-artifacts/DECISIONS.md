# DECISIONS — Spec 15 (append-only)

## D-001: No helper for the leader computation  (Iteration 1)
Context: `engine.ts` and `view.ts` both need the current trick winner.
Decision: both call `trickWinner(plays, trumpSuit, deck)` directly; no new helper, `trick.ts` untouched.
Rejected: a `currentLeader` wrapper in `trick.ts` (two one-line call sites do not justify it).
Consequences: BR-1502 holds trivially; the single rule stays in `trickWinner`.

## D-002: Seat-count handling in the property test  (Iteration 1)
Context: VC-1516 needs 2-6 seats on all presets, but some presets reject some seat counts.
Decision: the test skips combinations `createGame` rejects, and runs legacy and shipped rules with a seeded pseudo-random policy (no fast-check dependency).
Rejected: adding a property-testing dependency (BR-1507 forbids new dependencies).
Consequences: coverage is deterministic; both trump and no-trump hands are asserted present in the shipped default.

## D-003: Strip `leader` inside `serializeCommit` with a private helper  (Iteration 2)
Context: `leader` must never be stored (BR-1503) but `commit()`/`create()` return the parsed commit, which the service uses for responses.
Decision: a private `withoutLeader(events)` in `game-state-manager.ts`, applied in `serializeCommit` only; the returned commits are untouched, so 201 and new-move 200 carry `leader`. `game-service.ts` unchanged.
Rejected: stripping in the service before `commit` (the response would lose `leader`); a schema transform (changes read paths).
Consequences: stored and byte-compared forms are identical; only responses built from a fresh commit carry `leader`.

## D-004: `scripts/smoke.ts` retry step ignores `leader`  (Iteration 2)
Context: the deploy smoke script deep-compared the retried 200 with the original 200; the retry returns stored events without `leader`, so it failed (4 tests in `smoke.test.ts`). Plan revised by the orchestrator to include this file.
Decision: compare after removing `leader` from `card-played` events of both bodies; nothing else in the script changed; `smoke.test.ts` unchanged and passing.
Rejected: making the retry path return `leader` (contradicts FR-1513/A-4).
Consequences: `scripts/` is outside the BR-1504 `src app/api` diff but is listed in files touched.

## D-005: Existing service/API tests compare through `storedUpdate`/`storedEvents`  (Iteration 2)
Context: tests that equate a retry, race, `since` or conflict result with a fresh response or builder commit now differ by `leader`.
Decision: add two helpers to `service-fixtures.ts` and use them only at those comparisons; outcomes and status codes unchanged.
Rejected: loosening to `toMatchObject` (hides other drift).
Consequences: future tests of such paths should use the helpers.

## D-006: Drop spots as an absolutely placed band, trump positioned against the felt  (Iteration 3)
Context: spots must be CSS only with identical DOM; the trump must be at 25 % of the felt width; below 768 px rivals auto-flow in a count-dependent grid.
Decision: `TrickPile` is a band (width 100 % of `.center`, height 2 cards + gap) with `.drop` spots absolutely placed by `data-slot` (top row centred, left/right at the sides, human bottom-centre). Desktop `.center` is `position: static` so the absolute `.trump` resolves against `.felt` (`left: 25%; top: 50%`); on phones `.center` is `relative` and the trump sits at its left with `padding-left` reserved only when `data-has-trump`. One breakpoint (768 px) because `tap-targets.test.ts` allows only that; sizes use `clamp()` with `vw`.
Rejected: spots as grid items per seat cell (left spot collides with the trump column at 25 %; phone cells depend on rival count); JS measuring (BR-1507); a second 1024 px breakpoint (static test forbids).
Consequences: spots are near, not adjacent to, rival seats on phones (A-1 caveat); the felt is ~50 px taller at desktop than with the old pile.

## D-007: `Sin triunfo` label kept as the trump slot  (Iteration 3)
Context: spec VC-1507 says `trumpCard: null` has no trump slot, but spec 14 / existing tests show the `Sin triunfo` label on a dealt no-trump hand.
Decision: no card and no empty gap element in that case; the label remains (same `.trump` element, no test expectation changed). With nothing dealt there is no slot. Flagged for the orchestrator.
Rejected: removing the label (changes existing expectations).
Consequences: if the label must go, delete the second `.trump` block in `table.tsx` and update `hasTrumpSlot`.

## D-008: Two-tone leader ring  (Iteration 4)
Context: one colour cannot reach 3:1 against both the light felt (#2e7d4f) and the card face (#fffdf8); the user chose a two-tone ring (spec amended).
Decision: `--leader` gold (light #ffc928, dark #f2b705) is the outer 5px ring; `--leader-edge` #5c3d00 is the inner 2px line, both as `box-shadow` on `.play`. The tag is `--card-black` text on a `--leader` pill.
Rejected: changing `--felt`/`--card-face`; a drop shadow only.
Consequences: measured light: leader/felt 3.28, edge/face 9.73, tag 11.07; dark: leader/felt 5.61, edge/face 9.73, tag 9.37.

## D-009: Dimming opacity raised to 0.7  (Iteration 4)
Context: spec A-3 allows raising the 0.6 default if dimmed marks fall under 3:1. Computed (marks and face blended over the felt): at 0.6 the bastos green is 2.87:1 on the light felt (dark 3.12); 0.65 gives 3.10 minimum, 0.7 gives 3.34.
Decision: opacity 0.7 on `.play[data-dimmed]`, a margin over the 3.10 minimum at 0.65. The mark still needs the ring, tag and aria name, not colour alone.
Rejected: keeping 0.6 (fails for spanish-40 bastos in light).
Consequences: VC-1508 text says 0.6; the test asserts `data-dimmed`, not the number. Manual check of rendered contrast stays open.

## D-010: Leader mark as data attributes on `.play`, tag inside it  (Iteration 4)
Context: Iteration 3's single `.play` wrapper per spot.
Decision: `data-leader`/`data-dimmed` on `.play`; tag is a child of `.play` (counter-rotated against the tilt, `aria-hidden` since the name carries `, va ganando`). Dimming applies only when the leader seat is among the plays.
Rejected: mark on `.drop` or `.face` (the entry animation lives on `.face`).
Consequences: no change in `game-page.tsx`, `shape.ts` or `api-types.ts`.

## D-011: Trump slot anchored to the felt at every width  (Iteration 6)
Context: on phones the trump slot was positioned against `.center` (the band), so its y followed the band (0.56-0.73 of the felt) and moved during a hand when seat heights changed.
Decision: `.center` is never positioned; `.trump` is `position:absolute; top:50%` against `.felt` at all widths, `left:12px` on phones (the felt padding, same x as before, centre x 0.149), `left:25%` from 768 px. The band keeps `padding-left:76px` when a slot exists.
Rejected: keeping the slot in the band and nudging it (cannot be exactly centred or constant); JS measuring (BR-1507).
Consequences: y is 0.500 and constant at every width; whatever sits around the slot must make room for it (D-012).

## D-012: Phone room for the centred trump, CSS only  (Iteration 6)
Context: with the felt centre at 0.5 the slot (72 x 87 px, 120 px with the dealer line) collided with the rivals' seats: with up to 4 seats the single row of rivals ends at y 195 and the centre was too close (2 px overlap); with 5-6 seats the centre fell in the second row of rivals, columns 1-2 (x 31-237, y 203-327 at 375 x 667 with 6 seats). A centred slot at x 0.15 cannot clear that grid as it was; the grid had to change, which the task asked to stop and report only if no layout works, and one does.
Decision: (a) `.seats > :nth-child(4 of :not([data-slot='bottom']))` gets `grid-column: 2`, so with 5-6 seats the second rivals row sits in columns 2-3 and column 1 is free for the slot (the human is `order:99`, so the selector counts rivals only); (b) with up to 4 seats (`.felt:not(:has(.seats > :nth-child(5)))`) a `.center[data-has-trump]` gets `padding-top:60px`, moving the felt centre down by 30 px: measured clearance 20 px (11 px with the tallest rivals) even for the 120 px slot. Both are reset at >= 768 px. DOM and behaviour unchanged.
Rejected: `direction: rtl` on the felt (needs resets inside every child); a smaller trump card (changes the slot size); moving the trump off the felt centre (violates FR-1504); padding below the band (leaves a gap under the human's card).
Consequences: phone 3-4 seats page grows 667 -> 724 px, 6 seats 743 -> 747 px. Uses `:nth-child(n of S)` and `:has()`. Seat order in the second row is shifted one column on 5-6 seats.

## D-013: Spacing between drop spots from the tilt, human spot lifted  (Iteration 6)
Context: neighbouring cards overlapped by 2-4 px at >= 768 px (91 px2 at 768, left vs top-left) and by 1-2 px on phones; the human's card sat 3 px inside the seat box. A card tilted 8 degrees reaches 0.1 of its height beyond its box sideways and 0.06 of its width up and down.
Decision: `--spot-gap` = 0.25 card width (twice the sideways reach plus margin), `--row-gap` 10 px (12 px from 768), `--edge-top` 0 (4 px from 768) as the top row's distance below the band's top, `--edge` 0 (6 px from 768) as the human spot's distance above the band's bottom (a 0.4 px gap between top-row cards and the top seats at 1280 was too thin), band height = 2 cards + row gap + both edges; the 6 px inset of the side spots at >= 768 px is removed (`left:0`/`right:0`, as on phones) because it made left and top-left touch at 768 px.
Rejected: a larger band only at the bottom (does not separate rows); shrinking cards.
Consequences: desktop felt is 10 + 4 px taller than in iteration 3; at 1280 x 800 the page is 827 px with 3-4 seats (was 811 / 800) and still 800 with 6 seats.

## D-014: `Va ganando` tag inside the card's box  (Iteration 6)
Context: the tag straddled the bottom edge (`bottom:-9px`, one line, about 62 px wide on 40-58 px cards) and intersected neighbouring cards (11-104 px2 at >= 768 px) and the trump card (about 200 px2 at 375 with 6 seats).
Decision: `.tag` is `top:50%; left:0; right:0` of `.play` (card width), centred with `translateY(-50%)`, still counter-rotated, text wraps to two lines (9 px font, 10 px from 768, padding 1px 0 (1px 2px from 768), radius 6px; "ganando" at 9px is 38.5 px wide in a 40 px card). Its box lies inside its own card's box, so it cannot touch anything the card does not. Colours unchanged (11.07 / 9.37 : 1).
Rejected: top inner edge (covers the rank corner); above the card (touches the seats or needs band height); a narrower font on one line (still wider than a 40 px card).
Consequences: the tag covers the centre suit mark of the leading card; rank and suit remain in the corners. Check legibility by eye at 40 px.
