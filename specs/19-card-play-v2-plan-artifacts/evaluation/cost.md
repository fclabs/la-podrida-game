# Cost evidence: `ROLLOUT_WORK_V2` and the simulate ratio (NFR-1902, FR-1910, BR-1906)

Machine: the development laptop (macOS, Node v26.14 with the repo's Node 24 engine warning), nothing else running, runs back to back. Commands (wall time of the whole `pnpm` command, seconds, same seed prefix `sim`, 1,000 five-player `argentina-fidepo` games):

    pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1
    pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1+plan-play-v2
    pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1+plan-play-v1   (once, reference)

Code measured: the optimized rollout and weighting loops of Iteration 5 (`makeRolloutFast`, `makeWeigher`, `FastChooser`), importance weighting included (M = 4K proposals, `logWeight`, resampling), `ROLLOUT_WORK_V2 = 600`, `EPS = 0.15`, `POOL_FACTOR = 4`.

| arm | run 1 | run 2 | run 3 | median |
|---|---|---|---|---|
| `tree-bid-v1` | 59.1 | 59.2 | 59.0 | 59.1 |
| `tree-bid-v1+plan-play-v2` | 336.1 | 336.4 | 336.2 | 336.2 |
| `tree-bid-v1+plan-play-v1` (reference, 1 run) | 322.2 | | | 322.2 |

- **Median ratio `plan-play-v2` / `tree-bid-v1` = 336.2 / 59.1 = 5.69** (limit 6.0: PASS, margin 0.31 or 5%). `plan-play-v1` in the same session: 322.2 / 59.1 = 5.45 (spec 17 measured 5.36).
- **`ROLLOUT_WORK_V2 = 600`** (frozen). It is the smallest value of the allowed range (FR-1911 needs >= 600), so no larger value was tried: from `docs/card-play-model.md` §3.5 and the spec 17 measurements, +100 of work costs about +0.4 in the ratio (5.36 at 600, 5.76 at 700 for v1), which would put v2 at about 6.1, above the limit.
- `EPS = 0.15` and `POOL_FACTOR = 4` are unchanged (no tuning was needed, so no tuning prefix was used; BR-1905).

## What the first attempt cost (before the final optimization)

The first optimized loop (card indices, played bitmap, inline legal-card logic, points table, weigher) measured 382.9 s for one `plan-play-v2` run (ratio 6.49, over the limit). A profile showed an object-allocating closure (`copyAll`, created on every legal-card call and wrapped by the transpiler's `__name` helper) costing a noticeable share; replacing it with a method (plus a per-card index memo) brought the three runs above (5.69); the closure was the change that mattered in a 150-game check (the memo alone changed nothing measurable). The remaining time is dominated by the tracker's sampling (`rng.int`, `sample.ts`: about 48% of a profile, 4x more samples than v1 because of the pool) and by `structuredClone` in `runAiLoop` (about 15%, also paid by `tree-bid-v1`); both are outside the files this iteration may change.

## K table, `K_v2 = clamp(floor(600 / (L x R)), 8, 128)` (L legal cards, R remaining cards)

| L \ R | 1 | 5 | 10 | 20 | 40 | 80 | 120 |
|---|---|---|---|---|---|---|---|
| 1 | 128 | 120 | 60 | 30 | 15 | 8 | 8 |
| 2 | 128 | 60 | 30 | 15 | 8 | 8 | 8 |
| 3 | 128 | 40 | 20 | 10 | 8 | 8 | 8 |
| 5 | 120 | 24 | 12 | 8 | 8 | 8 | 8 |
| 8 | 75 | 15 | 8 | 8 | 8 | 8 | 8 |
| 12 | 50 | 10 | 8 | 8 | 8 | 8 | 8 |
| 17 | 35 | 8 | 8 | 8 | 8 | 8 | 8 |

Cells with `K_v2 < K_v1` over `1 <= L <= 17`, `1 <= R <= 120`: **none** (v1 uses the same formula with the same constant 600; pinned by a test in `tests/unit/players/plan-play-v2.test.ts`, FR-1911). Note that K counts resampled deals; v2 draws 4K proposals from the tracker to get them.
