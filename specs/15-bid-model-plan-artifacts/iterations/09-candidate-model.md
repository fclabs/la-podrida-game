# Iteration 9: Extract, train and export the real candidate model (operational)

Commit: see the orchestrator report. Message: `Phase 15 (9/11): record the candidate bid model run (artifacts only)`. Artifacts only.

STATUS: COMPLETE. All gates passed; candidate NOT committed.

Goal (plan): "Run the Python pipeline on the real dataset and produce a candidate model, without committing it." Environment: HEAD 9a1b15a, 10 CPUs, shared machine (load 2-10 at start), sklearn 1.7.2, numpy 2.5.5. Durations/RSS from `/usr/bin/time -l` (RSS in bytes; includes only the Python process group as reported).

## Commands and results

From `ml/bid-model`, run ids `bid-3p bid-4p bid-5p bid-6p`:

| Step | Command | Result |
|---|---|---|
| extract | `uv run bid-model extract --run-id bid-3p --run-id bid-4p --run-id bid-5p --run-id bid-6p --out ../../.data/features/v1` | rc 0; 1,115.8 s (18.6 min); peak RSS 13,851,820,032 B (13.85 GB); 0 null `play_mode` rows dropped; natural 10,000,000 of 52,496,000 rows, bidplay 52,504,000 rows |
| train | `uv run bid-model train --features ../../.data/features/v1 --out ../../.data/models/v1 --seed 1 --run-id bid-3p --run-id bid-4p --run-id bid-5p --run-id bid-6p` | rc 0; 576.6 s (9.6 min); peak RSS 12,082,511,872 B (12.08 GB) |
| export | `uv run bid-model export --model ../../.data/models/v1 --out ../../.data/models/v1/bid-tree-v1.json --fixture ../../.data/models/v1/bid-tree-predictions.json` | rc 0; "self-check 10000 rows OK"; 1.05 s |
| repeat | same `train` with `--out ../../.data/models/v1-repeat` (ran concurrently with the export) | 577.0 s, 12.08 GB; `model.json` sha256 identical; `cmp` identical to `v1/bid-tree-v1.json`; its `export` also produced a byte-identical model and fixture |

## Criteria

| Criterion | Result |
|---|---|
| FR-1544 (tree MSE <= 90 % of best comparison) | PASS: tree 1.02486, est_baseline 3.28671, group_mean 1.80241 (best); ratio 0.5686 (limit 0.9). `train` exit 0, `accepted: true` |
| NFR-1502 (extract <= 3 h, train <= 4 h, RSS <= 24 GB) | PASS: 0.31 h, 0.16 h, 13.85 GB / 12.08 GB |
| FR-1550 (export self-check; file <= 600 KB) | PASS: self-check 10,000 rows OK; 286,904 bytes |
| NFR-1504 (repeat gives identical tree) | PASS: sha256 3070e080... identical (not skipped) |
| No tracked file other than artifacts changed | PASS (`git status` showed only the artifact dir) |

## Metrics (test split 1,000,535 rows; train 7,999,464, validation 1,000,001)

| Predictor | MSE | MAE | hit rate |
|---|---|---|---|
| tree (raw pred; hit rate calibrated+rounded) | 1.0249 | 0.7235 | 49.86 % |
| est_baseline | 3.2867 | 1.1124 | 41.12 % |
| group_mean | 1.8024 | 1.0112 | 33.46 % |

Per `cards_dealt` (tree MSE / hit rate vs est_baseline MSE / hit rate; group_mean MSE):
1: 0.093/86.9 % vs 0.192/80.8 %; 2: 0.251/72.9 vs 0.436/66.0; 3: 0.426/63.0 vs 0.688/56.2; 4: 0.574/55.2 vs 0.933/49.5; 5: 0.706/50.0 vs 1.169/44.9; 6: 0.794/47.7 vs 1.362/41.5; 7: 0.878/45.5 vs 1.596/38.6; 8: 1.048/42.8 vs 2.070/36.3; 9: 1.192/39.4 vs 2.664/30.3; 10: 1.476/35.6 vs 3.918/23.5; 11: 1.647/32.4 vs 4.902/19.0; 12: 1.716/32.1 vs 5.542/17.5; 13: 2.353/27.1 vs 10.296/7.7; 14: 2.543/25.5 vs 11.662/6.1; 15: 2.645/24.9 vs 12.969/5.0; 16: 2.873/23.7 vs 15.017/4.3; 17: 4.810/18.4 vs 35.257/0.7. The tree beats est_baseline and group_mean on MSE at every `cards_dealt` (group_mean MSE e.g. 17: 6.680). Full numbers: `.data/models/v1/metrics.json`.

Calibration offsets by cards_dealt (1..17): 0.0, -0.1, -0.2, -0.3, -0.1, -0.2, -0.2, -0.3, -0.2, -0.4, -0.3, -0.3, -0.4, -0.5, -0.4, -0.5, -0.5.

Hyperparameters chosen: `max_leaf_nodes=4096`, `min_samples_leaf=200`, leaves 4096, validation MSE 1.01889. Grid (leaves x min-leaf 50/200/1000): validation MSE falls monotonically with leaves (256: 1.1004; 512: 1.0706; 1024: 1.0479; 2048: 1.0311; 4096: 1.0189); every cell fit the 600 KB limit (4096-leaf JSON about 286 KB). `trained_on`: runs bid-3p..bid-6p, rows 10,000,000, seed 1, sklearn 1.7.2, numpy 2.5.5.

## Files

Added: this record. Changed: `CONTEXT.md` (state + Known gaps), `DECISIONS.md` (note: none). Git-ignored outputs: `.data/features/v1`, `.data/models/v1`, `.data/models/v1-repeat`, `.data/logs/*`.

## Deviations

`train` needed `--run-id` (required without `--smoke`), so the plan's literal `train` line was run with the four run ids, as the orchestrator directed. No DECISIONS entry.

## Gotchas

- Best grid cell is the largest leaf count, so more leaves would still help; the 600 KB cap would allow roughly 8k+ leaves (about 70 B/leaf). Option for a `bid-tree-v2`, not needed now.
- FR-1522 note carried over: 3p made-bid 29.8 %.
- `train` is single-threaded (about 100 % CPU); `extract` is multi-core.

## For the next iteration (Iteration 10)

- Model: `/Users/fede/orca/workspaces/la-podrida-game/driftfish/.data/models/v1/bid-tree-v1.json` (copy to `src/players/models/bid-tree-v1.json`; sha256 `3070e080ca0af7131daea56ac38726c64b8f109b6236fc7d2c619311e3909834`, 286,904 bytes; do not reformat). Fixture: `.data/models/v1/bid-tree-predictions.json` (copy to `tests/fixtures/bid-tree-predictions.json`; sha256 `9321b27527b8ff3e9fc130df8172f0b0d495516843f54a849da26286d4853588`, 200 rows). Metrics: `.data/models/v1/metrics.json`.
- Evaluate first (FR-1564/FR-1561): `pnpm eval-bids --model .data/models/v1/bid-tree-v1.json` at 5,000 games per count, in the background. FR-1544 is already met (0.569); FR-1561 is the remaining gate.
- The committed model must keep `metrics` and `trained_on` as written; `.prettierignore` entry for `src/players/models/*.json` is due.
