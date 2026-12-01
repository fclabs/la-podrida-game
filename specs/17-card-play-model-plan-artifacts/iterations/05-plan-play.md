# Iteration 5: `plan-play-v1`

Commit: see the final report. Message: `Spec 17 iteration 5: plan-play-v1 rollout play policy`.

STATUS: COMPLETE.

## Criteria

All in `tests/unit/players/plan-play.test.ts` (`pnpm vitest run tests/unit/players/plan-play.test.ts`).

| Criterion | Evidence | Result |
|---|---|---|
| VC-1740 | toy 12-card 3-player position: to-bid-v1 plays S3 (means 0 in all 6 deals), plan-play-v1 plays H4 (mean 12 in all 6 deals); 200 recorded decisions: an independent reference rollout over the returned `samples` equals `scores` for every candidate, move = first top | PASS |
| VC-1741 | K for (2,30),(3,30),(8,48),(2,2) = 66, 44, 10, 128; `grep -rnE "Date\|performance\.now\|Math\.random" src/players/policies/plan-play.ts src/players/tracking` empty | PASS |
| VC-1742 | identical moves twice; rng spy stacks all start in `tracking/sample.ts` under `track.ts` sample | PASS |
| VC-1743 | `playedTricks: null` equals `to-bid-v1` for 200 decisions, throwing rng | PASS |
| VC-1714 | one move + throwing rng returns it (also with null history) | PASS |
| VC-1745 | stubbed `legalPlays`/`trickWinner` are called and changing them changes the scores; two states with swapped opponent hands give equal views and moves | PASS |
| VC-1746 | fixed deal (6H,5H / 3H,1H) hand-computed [12, 0] equals scores; always-lowest stub changes recorded scores | PASS |
| VC-1712 final, VC-1710 | `PLAY_POLICY_NAMES` = `['to-bid-v1','plan-play-v1']`; `tree-bid-v1+plan-play-v1` game: bids equal tree-bid-v1, plays legal | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (163 files passed, 2 skipped; 2,571 tests passed, 33 skipped) |

## Hands off

- `ROLLOUT_WORK = 4000` in `src/players/policies/plan-play.ts` (provisional, Iteration 8).
- `rolloutBudget(L, R)`; `scoreCandidates(view, moves, rng, knowledge): { scores: {move, mean}[]; samples: Deal[] }`; `scoreCandidatesWith(..., rule)` test hook.
- Per-decision cost: mean 1.4 ms (3p), 1.5 ms (4p), 1.8 ms (6p); p95 1.9 / 2.0 / 2.3 ms; max 9.2 ms (6p). Measured on random-play games, all hand sizes, with `performance.now` in a throwaway test.

## Files

Added: `src/players/policies/plan-play.ts`, `tests/unit/players/plan-play.test.ts`, this record.
Changed: `src/players/registry.ts`, `tests/unit/players/to-bid-composition.test.ts` (PLAY_POLICY_NAMES expectation), `CONTEXT.md`, `DECISIONS.md`.

## Deviations

None. D-008..D-010 record the interpretations.

## Gotchas

- `cardId` is rank then suit (`6H`).
- The toy deck in tests labels itself `french-52` only to satisfy the id type.
- Console output is silenced in vitest; use files for debugging output.
- Rollout cost is dominated by `knowledge.legalPlays` (builds a probe hand per call).

## For the next iteration

Iteration 6 can use `tree-bid-v1+plan-play-v1` and `random+plan-play-v1` as strategy names. Iteration 8 tunes `ROLLOUT_WORK`; p95 gate is 10 ms in 6-player games (now about 2.3 ms).
