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
