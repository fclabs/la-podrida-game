# Evaluation evidence: plan-play-v2 (spec 19)

Seed prefixes (all different):
- `tune-plays`: Iteration 5 first strength look (`bench-decision-ms.txt`), 6 players only. Not the gate.
- `ablate-plays`: ablations, `ablate-rules.txt` and `ablate-weights.txt` (descriptive only).
- `eval-plays` (the default prefix): the gate, used for nothing else. `eval-plays-gate.txt`.

Gate command (run once): `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate plan-play-v2 --games 1000`
Wall time: 59m 40s (limit 8 h, NFR-1903). 

Verdict: `gate: not met (FR-1906; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]`. Mean ESS 13.8.
v2 vs v1, made-bid diff / points diff: 3p -1.8 pp / -6.4 [-7.5,-5.3]; 4p -2.1 pp / -5.7 [-6.5,-4.9]; 5p -2.0 pp / -4.2 [-4.8,-3.6]; 6p -1.5 pp / -2.5 [-2.9,-2.1]. v2 decision time p95 1.33-1.68 ms.
Consequence (BR-1908): `plan-play-v2` stays registered but is not seated; `argentina-fidepo` keeps `tree-bid-v3+plan-play-v1`.

Ablations (1,000 games each, `ablate-plays`, v2 variant vs v1, points diff [95% CI]):
- `--ablate weights` (no importance weighting): 3p +2.1 [+1.1,+3.0]; 4p +0.9 [+0.1,+1.6]; 5p +0.4 [-0.1,+0.9]; 6p -0.1 [-0.4,+0.2]. Made-bid +0.6/+0.3/+0.2/-0.1 pp. ESS n/a.
- `--ablate rules` (v1 to-bid seat rule, weighted sampling kept): 3p -9.2 [-10.3,-8.2]; 4p -6.5 [-7.3,-5.7]; 5p -3.8 [-4.4,-3.2]; 6p -2.9 [-3.3,-2.4]. Made-bid -2.6/-2.4/-1.8/-1.7 pp. ESS 14.0.
Reading: the weighting is the harmful component; rollout-v2 does not hurt.
Determinism (VC-1921): two 20-game 3-player runs identical apart from the timing column.
