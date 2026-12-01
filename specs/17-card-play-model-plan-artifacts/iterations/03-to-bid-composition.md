# Iteration 3: `to-bid-v1` and composite strategy names

Commit: see the final report. Message: `Spec 17 iteration 3: to-bid-v1 play policy and composite strategy names`.

STATUS: COMPLETE.

## Criteria

| Criterion | Command | Result |
|---|---|---|
| VC-1730 four worked examples | `pnpm vitest run tests/unit/players/to-bid-composition.test.ts` | PASS |
| VC-1731 to-bid-v1 equals baseline-v1-tobid and tree-bid-v1 (200 games x 3..6); spanish-40 legal | same file | PASS |
| VC-1713 plain vs composite identical move sequences (tree-bid-v1, baseline-v1-tobid; 200 x 3..6) | same file | PASS |
| VC-1710, VC-1711, VC-1712 (incl. datagen rejection via `parseRunArgs`) | same file | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (161 files passed, 2 skipped; 2,545 tests passed, 33 skipped) |

## Hands off

- Rule helper: `chooseToBidCard(cards, trickPlays, trumpSuit, deck, bid, tricksWon): Card`, `cardStrength(...)` in `src/players/policies/to-bid.ts`.
- Registry: `PLAY_POLICY_NAMES`, `getPlayPolicy`, composite parsing in `getStrategy`.
- Test helper: `recordingStrategy` (`tests/unit/support/record-decisions.ts`).

## Files

Added: `src/players/policies/to-bid.ts`, `tests/unit/players/to-bid-composition.test.ts`, `tests/unit/support/record-decisions.ts`, this record.
Changed: `src/players/registry.ts`, `CONTEXT.md`, `DECISIONS.md`.

## Deviations

None. `STRATEGY_NAMES` untouched; datagen already validates against it so no script change.

## Gotchas

- Strength uses rank position in `deck.ranksHighToLow`, so it equals baseline's `rankValue` ordering on french-52 (verified by the 200-game equality tests).
- `chooseToBidCard` takes cards, not moves; rollouts have no `LegalMove` objects.

## For the next iteration

Iteration 4 (tracker) is independent of the registry. Iteration 5 must append `'plan-play-v1'` to `PLAY_POLICIES` in registry.ts and update the `PLAY_POLICY_NAMES` expectation in `to-bid-composition.test.ts`.
