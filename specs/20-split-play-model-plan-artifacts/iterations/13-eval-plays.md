# Iteration 13: eval-plays support for split-play-v1 / single-play-v1

Commit: see `git log` ("Add per-regime breakdown and split-play candidates to eval-plays").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| Pre-change capture | `pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 --candidate plan-play-v2` before editing, saved in scratch | done |
| VC-2015 (v2 unchanged) | same command after the change, `diff` against the capture | PASS (differs only in the timing column); also pinned as a masked literal in the new test (20 games) |
| VC-2015 (split, twice) | `pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 --baseline plan-play-v1 --candidate split-play-v1` x2, timing masked, `diff` | PASS (identical; `trump hands` and `no-trump hands` lines present) |
| VC-2016 synthetic | `verdict()` on four identical-result cells, pairs plan/plan and split/split (`pnpm vitest run tests/unit/scripts`) | PASS (`gate: not met (FR-1906 / FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]`) |
| VC-2017 | `... --players 3 --games 20 --bid tree-bid-v3 --baseline single-play-v1 --candidate split-play-v1` | PASS (differences + regime lines, no `gate:` line, exit 0) |
| VC-2027 eval-plays leg | `pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 --candidate split-play-v1` | PASS (`gate: not evaluated (partial run) [bid: tree-bid-v3]`, two regime lines, exit 0) |
| Gate wording | read spec FR-2041 and `verdict()` | PASS (criterion "every count: points-diff CI low > 0 and made-bid diff >= 0" is the existing one; failing format `<n>p` joined by `, `) |
| Checks | `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/scripts` | PASS (8 files, 98 tests; eval-plays file 34 tests, about 50 s) |

## What changed
- `scripts/eval-plays.ts`: `CompositeResult.regimePoints` (per game, mean over the hands of each regime of points per seat per hand, by `trumpSuit`); `Cell.regimeDiff` only for candidates `split-play-v1`/`single-play-v1`; `formatCell` prints the two regime lines after the candidate row; `verdict()` uses `FR-2041` for candidate `split-play-v1` and returns no line for a pair containing `single-play-v1`; `runCli` prints no verdict block when empty; `parseSixPlayerP95` exported; name column width `max(26, longest+1)`; header comment.
- `tests/unit/scripts/eval-plays.test.ts`: 9 new tests (v2 literal, regime lines and determinism, VC-2027 leg, VC-2017, zero diffs for split vs split, FR-2041 verdicts, synthetic equal candidate, single never gated, parser).
- Artifacts: CONTEXT.md (section 17), DECISIONS.md D-032..D-034, this record.

## Deviations
- None from the scope. Two small additions inside it: a pair containing `single-play-v1` as candidate also prints no gate line (D-033); the name column widens for the 26-character `tree-bid-v3+single-play-v1` (D-034), otherwise the ablation table was misaligned. Other candidates' output is byte-identical.

## Measured wall times (this machine; 20 games, plan-play-v1 vs split-play-v1, tree-bid-v3)
3p 20 s, 4p 14 s, 5p 10 s, 6p 16 s (about 1 s start-up each). Extrapolated per 1,000 games: 3p ~16 min, 4p ~11 min, 5p ~8 min, 6p ~13 min (gate about 50 min); ablation about 5 min per count. Decision ms p95 of split-play-v1 in these small runs: 0.20-0.33 ms (6p 0.20 with 4 games); `plan-play-v1` ~2 ms p95 at 3p.
Smoke numbers of the new policy (20 games, 3p): split vs plan-play-v1 points diff -9.7 [-15.6, -3.7] (not the gate run; 20 games).

## For the next iteration (14)
- Exact commands and output shapes: CONTEXT.md section 17. Games 1000 and seed prefix `eval-plays` are mandatory (FR-2041/FR-2042). `gate.txt` needs ONE process with all four counts (omit `--players`; `--preset argentina-fidepo` to skip spain) so the single `gate:` line is printed; per-count processes are only for durability and cross-checking (cells are deterministic).
- `parseSixPlayerP95(text)` is exported from `scripts/eval-plays.ts` (D-032); `null` = no evidence.
- Do not run long jobs in the foreground; leave no background process behind; machine should be quiet for the decision-time cell.
- Seating is untouched (`tree-bid-v3+plan-play-v1`).
