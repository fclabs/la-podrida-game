# Training cost (NFR-1803, recorded, not gated)

Machine: Apple Silicon, 10 cores, 64 GB RAM, macOS (Darwin 25.6). `OMP_NUM_THREADS=1` for every step (feasible; no evidence it had to be relaxed). scikit-learn 1.7.x as pinned; run from `ml/bid-model` with `/usr/bin/time -l`.

| Step | Wall time | Peak resident memory |
|---|---|---|
| `q4-extract` (4 runs, 26,250,000 decision rows read, 10,500,307 kept at fraction 0.4) | 2 min 29 s | 3.6 GB |
| `q4-train --report-variants` (12 fits per head, 144 pairs scored, variants A and B) | 27,667 s = 7 h 41 min (started 13:36, ended about 21:17) | 19.1 GB |
| `q4-export` (reload + 10,000-row check + fixture) | 9.8 s | 10.0 GB |

Spec budget: <= 4 h and <= 32 GB for extract + train. Memory is within budget; wall time is about 1.9 times the 4 h budget (single-threaded as required for determinism, plus the extra variant fits). Not a gate.

Commands (same output dir, same machine, D-006):

```sh
cd ml/bid-model
OMP_NUM_THREADS=1 uv run bid-model q4-extract --run-id q4-3p --run-id q4-4p --run-id q4-5p --run-id q4-6p --out ../../.data/features/q4
OMP_NUM_THREADS=1 uv run bid-model q4-train --features ../../.data/features/q4 --out ../../.data/models/q4 --run-id q4-3p --run-id q4-4p --run-id q4-5p --run-id q4-6p --report-variants
OMP_NUM_THREADS=1 uv run bid-model q4-export --model ../../.data/models/q4/q4-model.json --features ../../.data/features/q4 --out ../../src/players/models/bid-q-v4.json --fixture ../../tests/fixtures/bid-q4-predictions.json
```
