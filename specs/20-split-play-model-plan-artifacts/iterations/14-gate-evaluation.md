# Iteration 14: gate evaluation, single-vs-split, cost

Commit: see `git log` ("Record split-play-v1 gate evaluation, ablation and cost (artifacts only)"). No repository source changed.

## Verbatim gate line
`gate: not met (FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]`

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2016 | `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate split-play-v1 --games 1000 --seed-prefix eval-plays` (nohup, one process, exit 0); `grep -c "^gate:" evaluation/gate.txt` | PASS (exactly 1 gate line, `not met`, counts 3-6, 1,000 games each) |
| VC-2017 | same with `--baseline single-play-v1`; `grep -c "^gate:" evaluation/single-vs-split.txt` | PASS (paired differences, 0 gate lines) |
| VC-2020 p95 | `parseSixPlayerP95(gate.txt)` via one-off tsx script outside the repo | PASS: 0.14 ms <= 2 ms (baseline 1.14 ms) |
| VC-2020 deps | `git diff e2a6d12 -- package.json ml/bid-model/pyproject.toml` (e2a6d12 = commit before Iteration 1) | PASS (empty) |
| VC-2019 first half | `ls evaluation/` | PASS (gate.txt, single-vs-split.txt, cost.md) |
| NFR-2004 | `evaluation/cost.md` | PASS: 1.34 h elapsed, 3.09 h sequential (data + extract + train), 24 h limit |

## Gate numbers (split minus plan-play-v1; 95% CI; 1,000 games, paired)
| Players | made-bid diff (pp) | points/seat/game diff | trump hands pts/seat/hand | no-trump hands pts/seat/hand |
|---|---|---|---|---|
| 3 | -2.8 [-3.2, -2.5] | -9.9 [-11.0, -8.8] | -0.28 [-0.31, -0.25] | -0.33 [-0.44, -0.22] |
| 4 | -2.0 [-2.3, -1.8] | -5.5 [-6.3, -4.7] | -0.20 [-0.23, -0.17] | -0.26 [-0.36, -0.16] |
| 5 | -2.4 [-2.6, -2.1] | -5.0 [-5.5, -4.4] | -0.23 [-0.26, -0.20] | -0.29 [-0.37, -0.20] |
| 6 | -2.0 [-2.2, -1.7] | -3.4 [-3.8, -2.9] | -0.21 [-0.24, -0.18] | -0.15 [-0.22, -0.07] |

The candidate is worse in every cell and regime. 6-player decision time p50/p95: candidate 0.05 / 0.14 ms, baseline 0.47 / 1.14 ms. The machine was shared (load average 10.5 at start), but the p95 is 14x below the limit, so no quiet rerun was needed and `bench-decision-ms.txt` was not created.

## Single vs split (report-only)
Split minus single, points/seat/game [CI]: 3p +1.5 [+0.5, +2.5]; 4p +0.6 [-0.1, +1.3]; 5p -1.1 [-1.5, -0.6]; 6p -1.0 [-1.4, -0.7]. Made-bid pp: +0.4, +0.2, -0.5, -0.6. Verdict: the split gives a small gain only at 3 players and is slightly worse at 5 and 6, so there is no consistent evidence for the split over a single model.

## Wall times
Gate 2,453 s (40.9 min); ablation 1,093 s (18.2 min); machine Apple M1 Max, 10 cores, 64 GB. Details in `evaluation/cost.md`.

## Files
Added: `evaluation/gate.txt` (includes the pnpm banner and a node engine WARN line, since stdout is saved complete), `evaluation/single-vs-split.txt`, `evaluation/cost.md`, this record. Changed: CONTEXT.md (section 18). DECISIONS.md: no new decision. No background process left running.

## Deviations
None. Both evaluations ran sequentially in single processes; no code, seed, count or criterion changed (BR-2006).

## For the next iteration (15)
- Seating rule: seat `tree-bid-v3+split-play-v1` iff `gate: met` AND 6p p95 <= 2 ms. Gate is `not met` (NFR-2001 holds, 0.14 ms), so FR-2043 keeps `tree-bid-v3+plan-play-v1` seated; do not change `src/service/game-service.ts` seating. Add the pin/test that the seated strategy remains plan-play (and `plan-play-v1-explore` never seated, VC-2022).
- Iteration 16 docs must state these numbers and the "not seated" outcome in `docs/card-play-model.md`.
