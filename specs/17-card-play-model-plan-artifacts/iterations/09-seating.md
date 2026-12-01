# Iteration 9: gated seating in argentina-fidepo

Commit: see the final report. Message: `Spec 17 iteration 9: seat tree-bid-v1+plan-play-v1 in argentina-fidepo`.

STATUS: COMPLETE. Seating APPLIED (gate met).

## Gate check

`evaluation/eval-plays-default.txt` line 46: `gate: met (FR-1751)`; Iteration 8 record says MET.

## Changes

- `src/service/game-service.ts`: `createGame` strategy for `argentina-fidepo` is `'tree-bid-v1+plan-play-v1'` (was `tree-bid-v1`); other presets `random`. Doc comment updated. No strategy behavior changed.
- `tests/unit/service/create.test.ts` (VC-705) and `tests/unit/service/seat-strategy.test.ts` (per-preset matrix, default preset) assert the new name; new test: a stored game with `tree-bid-v1` AI seats loads and plays to game-over.
- `docs/deployment.md`: verified it already has the "Rollback limit (card-play model)" note from Iteration 1; not edited.

## RELEASE ORDERING (BR-1707)

This commit must ship in a release AFTER the one containing Iteration 1's `HandState.playedTricks`. Do not release them together: rolling back from a build that seats the new strategy to one without `playedTricks` would make stored games unreadable. Tell the operator.

## Criteria

| Criterion | Command | Result |
|---|---|---|
| VC-1752 | `npx vitest run tests/unit/service` (seat-strategy, create) | PASS |
| BR-1706 spec 08 API schema tests unchanged | part of `pnpm test` | PASS |
| typecheck / lint | `pnpm typecheck`, `pnpm lint` | PASS |
| full suite | `pnpm test` | PASS (165 files, 2584 tests passed, 33 skipped) |
| `pnpm test:sim` | skipped: sim tests use the engine `createGame` and set strategies explicitly (`tests/sim/harness.ts`); none depends on `game-service` seating | SKIPPED |

## Decisions

None new.

## Hands off

Seating applied; release-ordering note for Iteration 10 docs (document that argentina-fidepo seats `tree-bid-v1+plan-play-v1` and the release order).
