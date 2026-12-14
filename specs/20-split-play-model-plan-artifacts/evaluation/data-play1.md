# Data play1: validation and row counts (Iteration 11)

Datasets: `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/` (read-only). Validate run 2026-12-13 from the live tree with `--out` pointing there: `pnpm generate-data validate --run-id play1-<n>p --out <datasets dir>`; all four `status: OK`, `record: plays`, exit 0.

## VC-2003 (FR-2003)
| Run | Games | Hands | Decisions | Made-bid rate | 30-70 % | Result |
|---|---|---|---|---|---|---|
| play1-3p | 10,000 | 350,000 | 9,690,000 | 49.4 % | yes | PASS |
| play1-4p | 10,000 | 270,000 | 7,800,000 | 59.3 % | yes | PASS |
| play1-5p | 10,000 | 210,000 | 6,000,000 | 66.5 % | yes | PASS |
| play1-6p | 10,000 | 170,000 | 4,800,000 | 72.0 % | no | **WAIVED** (not PASS) |

WAIVED by operator decision (D-029): the made-bid rate rises with player count under `tree-bid-v3+plan-play-v1-explore`; no regeneration, no recipe change. Only the 6p upper bound is waived.

## Kept rows after play-extract (`--workers 8`, 131.7 s wall)
Total: 28,290,000 play rows, 8,999,368 forced single-move rows dropped, kept 8,250,839 (trump 3,679,300 of 14,719,093 candidates; no_trump 4,571,539). Splits train 6,615,070 / validation 827,294 / test 808,475.

| Run | no_trump | trump (1-in-4) | total kept | train / validation / test |
|---|---|---|---|---|
| play1-3p | 1,294,692 | 1,521,389 | 2,816,081 | 2,251,856 / 283,243 / 280,982 |
| play1-4p | 1,228,016 | 1,045,001 | 2,273,017 | 1,831,094 / 221,885 / 220,038 |
| play1-5p | 1,087,896 | 669,309 | 1,757,205 | 1,409,548 / 179,052 / 168,605 |
| play1-6p | 960,935 | 443,601 | 1,404,536 | 1,122,572 / 143,114 / 138,850 |

Row-count criterion (>= 1,000,000 kept rows per regime across the four runs): trump 3,679,300 and no_trump 4,571,539. PASS. (Note: the 4,571,539 no_trump rows are after the forced-move drop; no-trump is 1.0-1.3M per player count.)
Features dir: `/Users/fede/orca/workspaces/la-podrida-game/featherduster/.data/features/play1/` (40 Parquet files, 109 MB).
