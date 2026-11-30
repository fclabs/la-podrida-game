# Iteration 1: Artifacts, baseline-v1 and baseline-v1-tobid

Commit: see the orchestrator report (not amended). Message: `Phase 15 (1/11): baseline-v1 and baseline-v1-tobid strategies, playMode, artifacts`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1500, 1501, 1502 (bids, jitter, dealer tie, 1-card no-trump) | `pnpm vitest run tests/unit/players/baseline.test.ts` | PASS |
| VC-1503 (playMode 49-51 % over 100,000 ids, pure, pinned) | same | PASS |
| VC-1504, 1505 (following / leading both modes) | same | PASS |
| VC-1506 (1,000 five-player baseline-v1 games, ledger + final invariants) | same | PASS (about 40 s) |
| VC-1507 partial (`getStrategy('random')` same object, spec-04 suite) | `pnpm test` | PASS (145 files passed, 1 skipped) |
| VC-1553 (UnsupportedDeckError with `RO`, bid and play, 2 strategies) | same test file | PASS |
| VC-1558 baseline half | same test file | PASS |
| BR-1501 golden pins (5 bids, 5 playMode, 7 fnv1a32) | same test file | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS |

`UnsupportedDeckError` for `tree-bid-v1` is checked in Iteration 6 (the strategy is not built yet).

## Files

Added: `src/players/strategies/baseline.ts`, `tests/unit/players/baseline.test.ts`, `specs/15-bid-model-plan-artifacts/{CONTEXT.md,DECISIONS.md,iterations/01-baseline-strategies.md}`.
Changed: `src/players/registry.ts` (two registrations), `tests/unit/players/registry.test.ts` (`STRATEGY_NAMES` assertion, Interpretation 10).

## Deviations

- The 1,000-game test checks `checkInvariants` on the final state only, not per move (D-003); the ledger is per move. `tests/sim/harness.ts` was not reused because `simSeats` cannot set `strategy`; the test builds seats and uses `createGame`, `createPlayers`, `runAiLoop`, `createLedger` directly.
- Extra exports beyond the Hands-off list: `BASELINE_V1`, `roundHalfUp`, `rankValue`, `chooseToBidPlay` (the last is for `tree-bid-v1`, FR-1552).

## Gotchas

- `pnpm` prints an engine warning (node 26 vs 24); harmless.
- Rank `'10'` is a two-character rank: card ids are `10S`; `parseCard` takes the last char as suit.
- A hand-built `PlayerView` in tests needs only `gameId, handIndex, you, yourHand, trumpCard, seats[you], currentTrick`.

## For the next iteration

Pinned `fnv1a32` (string, unsigned value) pairs, UTF-8 bytes, for the Python test of Iteration 4:

| string | value |
|---|---|
| `` (empty) | 2166136261 |
| `a` | 3826002220 |
| `foobar` | 3214735720 |
| `g-1\|0\|0` | 47088736 |
| `sim\|3\|2` | 880801663 |
| `bid-5p-000042\|20\|4` | 4247700007 |
| `ñandú\|1\|1` | 3049619283 |

(In the strings, `|` is the literal pipe character; `ñandú` is non-ASCII to test UTF-8.) Pinned `playMode` values: (`g-1`,0,0) natural; (`g-1`,0,1) to-bid; (`game-a`,5,2) natural; (`game-a`,5,3) to-bid; (`bid-5p-000042`,7,3) natural.

Export signatures: see CONTEXT.md "Public interfaces". Iteration 2 needs `playMode` and the strategy names for the `play_mode` column (FR-1511); `STRATEGY_NAMES` is read by `scripts/datagen/args.ts`, so `baseline-v1` seats already validate. Iteration 3 should use `estimateTricks(hand, trumpSuit)` for `est_baseline` and `rankValue` for rank values.
