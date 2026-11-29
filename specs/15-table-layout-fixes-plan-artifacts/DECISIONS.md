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
