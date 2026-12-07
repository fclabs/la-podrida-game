# Iteration 10: gate evaluation, evidence, conditional seating

Commit: see `git log` ("Spec 18: tree-bid-v4 gate evaluation and seating"). Gate NOT MET; no seating change (evidence-only commit). The plan stops here until the operator confirms.

## Criteria
- VC-1814 PASS: `pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1 --games 2000 | tee .../eval-bids-q-gate.txt`: per count 3-6 both made-bid rates, points diff with 95 % interval, final line `gate: not met (failing: 3p, 4p, 5p, 6p)` (not a partial run). Wall time 3,749 s.
- VC-1815 PASS: `--players 3 --games 40` run twice, `diff` empty.
- VC-1817 PASS (gate not met branch): `tests/unit/service/seat-strategy.test.ts` still expects `tree-bid-v3+plan-play-v1` (untouched), `registry.test.ts` still lists `tree-bid-v4`.
- VC-1823 second half PASS: full chain recorded in `evaluation/README.md` (mentions D-007).
- PASS: `pnpm typecheck && pnpm lint && pnpm test && pnpm test:sim` (177 files / 2,728 tests; sim 10,005 tests); `git diff main -- package.json` is empty.

## Gate numbers
3p: made 51.7 vs 50.7 (+1.1 pp), points +1.4 [-0.2, +3.1]. 4p: 60.9 vs 60.8 (+0.1), -0.5 [-1.6, +0.7]. 5p: 67.8 vs 67.5 (+0.3), +0.2 [-0.7, +1.0]. 6p: 72.8 vs 73.1 (-0.3), -0.4 [-1.1, +0.2].

## Files
Added: `evaluation/eval-bids-q-gate.txt`, `evaluation/README.md`, this record. Changed: `CONTEXT.md`. No src, test or DECISIONS change (no new decision).

## Deviations
None. The gate was run once with the default prefix.

## Gotchas
- The gate takes about 62 min; output appears per count only when that count finishes. The tee file starts with the pnpm engine warning banner (Node 26 here).

## For the next iteration
- Verdict `not met`; seating still `tree-bid-v3+plan-play-v1`; `tree-bid-v4` registered, not seated. Evidence: `evaluation/README.md`, `evaluation/eval-bids-q-gate.txt`, `offline-report.txt`. Do not run Iteration 11 (docs of a negative result) without operator confirmation.
