# Training report: split-play / single-play models (Iteration 11)

Data: runs `play1-3p`..`play1-6p` (see `data-play1.md`). Machine: 10 cores, 64 GB, Apple silicon. `OMP_NUM_THREADS` unset (default threads). No `--smoke`.

## Commands (from `ml/bid-model`)
```
uv run bid-model play-extract --run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p \
  --datasets /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets \
  --out /Users/fede/orca/workspaces/la-podrida-game/featherduster/.data/features/play1 --workers 8
uv run bid-model play-train --features .../.data/features/play1 --out .../.data/models/play1 \
  --run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p
```
Models dir: `/Users/fede/orca/workspaces/la-podrida-game/featherduster/.data/models/play1/` (`trump.joblib`, `notrump.joblib`, `single.joblib`, `report.json`; joblib files about 1.45 MB each).

## Results (full grid; recipe unchanged: lr 0.08, min_samples_leaf 200, random_state 1)
| Model | Rows train / val / test | Chosen cell | Est. JSON bytes | Val MSE | Test MSE | State-only baseline test MSE | Below baseline | Export condition (MSE < baseline and <= 1,500,000 B) |
|---|---|---|---|---|---|---|---|---|
| trump | 2,950,386 / 367,934 / 360,980 | 400 x 31 | 835,879 | 17.1302 | 17.1522 | 18.8382 | yes | PASS |
| notrump | 3,664,684 / 459,360 / 447,495 | 400 x 31 | 837,501 | 16.6695 | 16.6342 | 17.8495 | yes | PASS |
| single | 6,615,070 / 827,294 / 808,475 | 400 x 31 | 836,392 | 16.9495 | 16.9446 | 18.3233 | yes | PASS |

Improvement over baseline: trump 1.686, notrump 1.215, single 1.379 MSE points. Winner is the largest cell for every model (validation MSE still falling at 400 x 31; grid fixed by spec, no retuning).

All cells (validation MSE / JSON bytes), all fit the limit:
| Model | 200x15 | 200x31 | 400x15 | 400x31 |
|---|---|---|---|---|
| trump | 17.696 / 205,039 | 17.342 / 418,991 | 17.376 / 406,640 | 17.130 / 835,879 |
| notrump | 16.950 / 205,608 | 16.778 / 419,791 | 16.792 / 407,617 | 16.669 / 837,501 |
| single | 17.482 / 205,174 | 17.153 / 419,065 | 17.208 / 406,815 | 16.950 / 836,392 |

## Wall times (NFR-2004; input to cost.md in Iteration 14)
| Step | Wall time | Notes |
|---|---|---|
| Data generation | 4,139 s (3p), 2,892 s (4p), 1,962 s (5p), 1,439 s (6p) | from `play1-<n>p.log` durations; the four ran concurrently, `--workers 2` each, so elapsed is about 4,139 s (1.15 h); sum 10,432 s |
| play-extract | 131.7 s | `--workers 8`, peak RSS 4.36 GB (917 s user) |
| play-train | 560 s (9.3 min) | default threads, peak RSS 6.75 GB (3,941 s user) |
| Total (elapsed) | about 4,831 s (1.34 h) | NFR-2004 limit 24 h: PASS (sequential sum 10,432 + 132 + 560 = 11,124 s = 3.1 h, also PASS) |

Predicted 10+ min and < 7 GB: observed 9.3 min and 6.75 GB (just under the 7 GB projection).
