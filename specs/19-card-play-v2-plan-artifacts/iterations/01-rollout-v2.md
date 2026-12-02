# Iteration 1: artifacts and `rollout-v2`

Commit: see `git log` ("Spec 19: rollout-v2 seat rule"); SHA appended in the final report.

## Criteria
- VC-1901/VC-1902 PASS: `pnpm vitest run tests/unit/players/rollout-v2.test.ts` (12 tests: master lead, R1, need>=r, only trumps, 3-vs-2 suits, 4C+2D/AD, A and K, no-trump, played-card master, suit tie, 500-state property vs `chooseToBidCard`).
- VC-1916 PASS: same file; context key set asserted (no other-seat field), deep-equal contexts give the same card.
- `pnpm typecheck` PASS. `pnpm lint` PASS (after `prettier --write` on the two new files).
- `pnpm vitest run tests/unit/players` PASS (plan-play, to-bid-composition, plan-play-golden unchanged).
- Artifacts PASS: this record, CONTEXT.md, DECISIONS.md (D-001, D-002).

## Files
Added: `src/players/policies/rollout-v2.ts`, `tests/unit/players/rollout-v2.test.ts`, `specs/19-card-play-v2-plan-artifacts/{CONTEXT.md,DECISIONS.md,iterations/01-rollout-v2.md}`. Changed/deleted: none.

## Deviations
None. R2/R1 candidates are drawn from `legal` (D-002).

## Gotchas
- `cardStrength(card, trump, null, deck)` for a leading card gives tier 2 trump / 0 other, so "strongest non-trump" and "weakest trump" reuse it; ties go to the first legal card.
- Local node is v26 (engine warning only).

## For the next iteration
Hands-off interface is in CONTEXT.md "Public interfaces". Iteration 3 must build per seat: `hand` (the simulated hand), `playedIds` (real tricks + current trick + rollout plays, as `cardId`s) and `deckCards = buildDeck(knowledge.deck, players)` once per decision; suit tie is `deckCards` suit order. Iteration 2 (weights) calls this with `legal` from `knowledge.legalPlays` and the real `playedIds` at each observed play.
