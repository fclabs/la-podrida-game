# Iteration 2: importance weights and systematic resampling

Commit: "Spec 19: importance weights and systematic resampling"; SHA in the final report (`git log`).

## Criteria
- VC-1903 PASS: `pnpm vitest run tests/unit/players/weights.test.ts` (no observed plays -> log-weight 0 and ESS = pool size; hit/miss ratio equals (1-EPS+EPS/L)/(EPS/L) within 1e-12 with L = 3; completed-trick hand reconstruction checked against a hand-computed value).
- VC-1904 PASS: same file (6-player synthetic fixture with 120 observed opponent plays: finite log-weights below -100, best relative weight exactly 1, no NaN; hand-computed cumulative fixture 1:2:3:4 with u = 0.5 gives [B,C,D,D], ESS = 1/0.3; u = 0 gives [A,B,C,C,D]; dominant proposal gives K copies; equal weights over M = 4K select indices 0,3,7,11; real recorded decisions weigh finitely).
- VC-1905 (module) PASS: same file (counting rng: exactly 1 `int`, 0 `shuffle` in `resample`; `logWeight` takes no rng; same seed -> identical output; changing a seat that played nothing leaves the weight unchanged).
- `pnpm vitest run tests/unit/players/weights.test.ts tests/unit/players/tracking.test.ts tests/unit/players/plan-play.test.ts tests/unit/players/rollout-v2.test.ts` PASS (51 tests; the three existing files unchanged).
- `pnpm typecheck` PASS. `pnpm lint` PASS.
- Artifacts PASS: this record, CONTEXT.md, DECISIONS.md (D-003).

## Files
Added: `src/players/tracking/weights.ts`, `tests/unit/players/weights.test.ts`, `specs/19-card-play-v2-plan-artifacts/iterations/02-weights.md`. Changed: `src/players/tracking/index.ts` (one export line), `CONTEXT.md`, `DECISIONS.md`. Deleted: none.

## Deviations
None to the scope. VC-1904's fixture is synthetic (a real hand cannot have 100 opponent plays); see D-003.

## Gotchas
- Hand at observed play (t, p) = `deal.hands.get(seat)` + that seat's cards played at trick t and later (incl. the current trick). Seats absent from the deal get an empty base hand.
- `view.seats[seat].bid` null counts as 0; `tricksWon` is recomputed from `playedTricks[].winner`, not `view.seats[].tricksWon`.
- `resample` returns the same `Deal` object references (no copies); duplicates share identity.
- Test views need `scoreboard`; built with `as unknown as PlayerView`.

## For the next iteration
Hands-off interface is in CONTEXT.md "Public interfaces". Policy flow: null history -> `to-bid-v1`; else `M = POOL_FACTOR * K`, `pool = M x tracker.sample(rng)`, `lw = pool.map(d => logWeight(d, view, knowledge, EPS))`, `{deals, ess} = resample(pool, lw, K, rng)`. The rng stream order is all sample calls, then the single resample int. Cost scales with observed plays x M, so it counts in NFR-1902 and is the first thing to cut (the `weights` ablation should bypass it: take K samples directly). `logWeight` builds `buildDeck` and the play lists per call; if profiling shows it hot, hoist the shared parts (observed list, wins, deckCards) out of the per-proposal call in Iteration 5 without changing results.
