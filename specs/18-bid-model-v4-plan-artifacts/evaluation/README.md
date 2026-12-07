# Gate evaluation: `tree-bid-v4+plan-play-v1` vs `tree-bid-v3+plan-play-v1`

Verdict: **gate: not met (failing: 3p, 4p, 5p, 6p)**. Seating is unchanged (BR-1806): `argentina-fidepo` still seats `tree-bid-v3+plan-play-v1`. `tree-bid-v4` stays registered.

Command (run once, default seed prefix `eval-q`, 2,000 games per count, on a 10-core Apple Silicon machine):

```sh
pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1 --games 2000 | tee specs/18-bid-model-v4-plan-artifacts/evaluation/eval-bids-q-gate.txt
```

Wall time: 3,749 s (62 min 29 s). Raw output: `eval-bids-q-gate.txt`.

| Players | made-bid candidate | made-bid baseline | made diff (pp) [95 %] | points/seat/game diff [95 %] | cell |
|---|---|---|---|---|---|
| 3 | 51.7 % | 50.7 % | +1.1 [+0.6, +1.5] | +1.4 [-0.2, +3.1] | fail (low end <= 0) |
| 4 | 60.9 % | 60.8 % | +0.1 [-0.3, +0.6] | -0.5 [-1.6, +0.7] | fail |
| 5 | 67.8 % | 67.5 % | +0.3 [-0.1, +0.8] | +0.2 [-0.7, +1.0] | fail |
| 6 | 72.8 % | 73.1 % | -0.3 [-0.6, +0.1] | -0.4 [-1.1, +0.2] | fail |

No count has a points interval above zero; v4 is statistically indistinguishable from v3 in play (3p is closest, +1.4 with the interval just touching zero). No second run with another seed prefix was made.

Determinism (VC-1815): `--players 3 --games 40` run twice, outputs identical (diff empty).

Offline result (Iteration 9, `offline-report.txt`): test MSE of predicted points 17.5505 (v4) vs 17.6270 (v3) on 1,048,130 rows of the played bid: the offline gate passed, with a small margin. Head-M log loss 0.5375, calibration max decile gap 0.0071.

Attribution (variants A/B/C, test MSE on the same rows):
- A, v3 recipe (one regression head, v2 features) retrained on the round-4 data: 17.5746.
- B, A with the v3 features (49): 17.5837 (the new features alone did not help).
- C, the candidate (two heads, 49 features): 17.5505, equal to the offline (a) number.

Full chain (VC-1823): data round 4 (Iteration 8, `data-round-4.md`), `q4-extract` / `q4-train` / `q4-export` (Iteration 9, `training-cost.md`; the extractor needed the operator-approved fix D-007 because the recorder writes a null `play_mode` for `tree-bid-v3-explore`), and this gate (Iteration 10) were each run once. The chain ends at `gate: not met`, so no seating change.
