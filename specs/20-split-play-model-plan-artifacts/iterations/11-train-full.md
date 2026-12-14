# Iteration 11: train on the full data

Commit: see `git log` (message "Train split and single play models on the full dataset (artifacts only)"). No code change.

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2003 3p / 4p / 5p | `pnpm generate-data validate --run-id play1-<n>p --out <datasets dir>` | PASS (status OK, 49.4 / 59.3 / 66.5 %) |
| VC-2003 6p | same | **WAIVED** (status OK; made-bid 72.0 % > 70 %; operator waiver, D-029; not a PASS) |
| Smoke chain | `scripts/smoke-play-pipeline.sh <scratchpad>/smoke` | PASS (exit 0, byte-identical legs) |
| Row counts >= 1M kept per regime | `play-extract --run-id play1-3p..6p --datasets <dir> --out .data/features/play1 --workers 8` | PASS (trump 3,679,300; no_trump 4,571,539; per player count in `evaluation/data-play1.md`) |
| VC-2007 three test MSEs and baselines | `play-train --features .data/features/play1 --out .data/models/play1 --run-id play1-3p..6p` | PASS (trump 17.152 vs 18.838; notrump 16.634 vs 17.850; single 16.945 vs 18.323; cells 400x31 each; in `evaluation/training-report.md`) |
| Test MSE below baseline (all three) | same | PASS (all below; export would not refuse any) |
| NFR-2004 | wall times | PASS (about 1.34 h elapsed: generation 4,139 s concurrent + extract 132 s + train 560 s; limit 24 h) |
| Artifacts only | `git status` before commit | PASS (only the artifact dir changed; `.data` ignored) |

## Numbers (full tables in `evaluation/`)
- Kept rows 8,250,839: trump 3,679,300 (1-in-4 of 14.7M candidates), no_trump 4,571,539; 8,999,368 forced single-move rows dropped of 28,290,000.
- Estimated JSON: 835,879 / 837,501 / 836,392 bytes (trump / notrump / single), limit 1,500,000.
- Validation MSE: 17.130 / 16.669 / 16.950. Peak RSS: extract 4.36 GB, train 6.75 GB. `OMP_NUM_THREADS` unset.

## Files
Added: `evaluation/training-report.md`, `evaluation/data-play1.md`, this record. Changed: `CONTEXT.md` (section 15), `DECISIONS.md` (D-029). Outputs (not committed): `/Users/fede/orca/workspaces/la-podrida-game/featherduster/.data/features/play1/`, `/Users/fede/orca/workspaces/la-podrida-game/featherduster/.data/models/play1/`.

## Deviations
- VC-2003 for play1-6p WAIVED by the operator (D-029); first stopped at the gate, then continued on the operator's decision.
- Elapsed generation time is the longest run (runs were concurrent); sequential sum is also given.

## Gotchas
- Winner is the largest grid cell for all models (validation MSE still improving); the recipe is fixed by the spec, so no retuning was done.
- Training wall time of 560 s included a brief concurrent row-count script (a few seconds of CPU).
- Foreground commands in this environment are moved to the background after about 180 s; poll with short loops.

## For the next iteration (12)
- Export: `cd ml/bid-model && uv run bid-model play-export --model /Users/fede/orca/workspaces/la-podrida-game/featherduster/.data/models/play1 --out-dir <repo>/src/players/models --datasets /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets` (real fixtures at the default `tests/fixtures/` paths). Expect three files of about 0.84 MB each; none refused.
- Cite VC-2003 as WAIVED for 6p in cost.md and docs. Cost inputs: `evaluation/training-report.md`.
