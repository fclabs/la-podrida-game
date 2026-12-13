# Cost (NFR-2004), spec 20 split-play-model

Machine: Apple M1 Max (`sysctl -n machdep.cpu.brand_string`), 10 cores (`hw.ncpu`), 64 GB RAM (`hw.memsize` 68,719,476,736 B), macOS (Darwin 25.6.0), Node v26.15.0. The machine is a shared workstation (other sessions running; load average 10.5 / 19.5 / 14.0 at the start of the gate run).

| Step | Wall time | Source |
|---|---|---|
| Data generation (4 runs, concurrent, `--workers 2` each) | 4,139 s elapsed (3p 4,139, 4p 2,892, 5p 1,962, 6p 1,439; sum 10,432 s) | Iteration 3 launch 2026-12-13 13:09:33 -03, `play1-<n>p.log` durations, `training-report.md` |
| play-extract (`--workers 8`) | 131.7 s | `training-report.md` (Iteration 11) |
| play-train (3 models, grid) | 560 s | `training-report.md` (Iteration 11) |
| Gate run (`plan-play-v1` vs `split-play-v1`, 1,000 games x 3/4/5/6 players, one process) | 2,453 s (40.9 min), 2026-12-13 18:28:25 -> 19:09:18 | Iteration 14 |
| Ablation (`single-play-v1` vs `split-play-v1`, same settings, one process) | 1,093 s (18.2 min) | Iteration 14 |

NFR-2004 covers data generation + extraction + training (limit 24 h):
- Elapsed (generation runs concurrent): 4,139 + 132 + 560 = 4,831 s = 1.34 h. PASS.
- Summed as sequential (10,432 + 132 + 560): 11,124 s = 3.09 h. PASS.
- Including gate and ablation: elapsed 4,831 + 2,453 + 1,093 = 8,377 s = 2.33 h; sequential 11,124 + 3,546 = 14,670 s = 4.07 h. Both well below 24 h. PASS.
