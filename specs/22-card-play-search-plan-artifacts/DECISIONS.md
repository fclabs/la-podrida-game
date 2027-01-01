# Decisions: spec 22

## D-001 (Iteration 1): `plan-play-v3` reuses `plan-play-v2`'s scoring function
`scoreCandidatesWith` got one optional option, `budget` (default `rolloutBudgetV2`). v3 calls it with
`weights: false`, `rolloutV2Fast` and `rolloutBudgetV3`. v2 behaviour is unchanged (golden passes).

## D-002 (Iteration 1): v3 validates the decision before calling the shared function
So that its error messages name `plan-play-v3` without editing v2's messages.

## D-003 (Iteration 1): registry position
`plan-play-v3` follows `plan-play-v2`, so `split-play-v1` and `single-play-v1` stay last.

## D-004 (Iteration 1): existing tests updated for the new registered name
The four literal `PLAY_POLICY_NAMES` assertions gained `plan-play-v3`, and the `eval-plays` test that
used `plan-play-v3` as its unknown-policy example now uses `plan-play-v9`. No golden or determinism
test changed.

## D-005 (Iteration 2): the head-to-head baseline row times the same seat
The baseline row's `decision ms` is the baseline policy at seat `i mod N` in the baseline arm, over
decisions with at least two legal cards, so both rows of a block are comparable.

## D-006 (Iteration 2): head-to-head prints no regime lines
Split-play candidates get the FR-2211 columns only. The `ess:` line is kept for a `plan-play-v2`
candidate (candidate seat only).

## D-007 (Iteration 2): when workers are used
`--workers 1` plays in the main thread in both modes (tuning and timing run without worker overhead).
With `W > 1`, a pool of `min(W, tasks)` threads is created per block; one task is one game
(whole table: one composite; head-to-head: both arms).

## D-008 (Iteration 3): the measured service also records statistics
The harness wires `StatsManager` as the app's service factory does, so the move that ends a game
includes the statistics write (one sample per game).

## D-009 (Iteration 3): one temporary store per run, removed afterwards
All games of a run share one new directory under the OS temp directory (game ids differ); the script
deletes it when it finishes.

## D-010 (Iteration 4): `ROLLOUT_WORK_V3 = 320_000`, frozen
All six candidates meet both limits, so BR-2204 takes the largest. At 320,000: tune decision p95
50.90 / 49.30 / 51.18 / 54.30 ms at 3 / 4 / 5 / 6 players (limit 100), human move p95 249.6 ms
(limit 500). There is no larger candidate. Points and made-bid figures in the tuning files were not
used. Evidence: `evaluation/tune-h2h-<W>.txt` and `move-time-<W>.txt`; table in
`iterations/04-budget.md`.

## D-011 (Iteration 4): how the v3 golden decisions are sampled
Games are played with `random+plan-play-v1` (cheap) and only the kept decisions are decided by v3.
At most 7 decisions per game, 29 apart, so the 50 cover both presets and 3..6 players. (The v1 and
v2 recorders keep every 12th with no cap, and their fixtures all come from one 3-player
`argentina-fidepo` game; they were left unchanged.)

## D-012 (Iteration 5): `gate.txt` is the gate command's stdout, with nothing added
It starts with pnpm's echo of the command, which records the seed prefix that the program output
does not print (VC-2218). Wall time and load are in `iterations/05-gate.md`.

## D-013 (Iteration 5): the v3 seating rule matches the exact gate line
`seatingViolationsV3` allows `plan-play-v3` only under
`gate: met (FR-2213) [bid: tree-bid-v5-hybrid]`; a `met` line of another gate or bid does not count.
NFR-2201/2202 are not parsed by the test (their evidence is the tuning files).

## D-014 (Iteration 6): whole-game tests inject the previously seated strategy
`FAST_AI_STRATEGY = 'tree-bid-v5-hybrid+plan-play-v1'` (test fixtures) rather than longer timeouts:
those tests keep their earlier behaviour and speed. `makeApi` and `inProcessApi` inject it for all
their users. One test plays the real default to game over (ledger R-011).

## D-015 (Iteration 6): the spec 20 assertions swap only the search policy
They still derive the expected name from the spec 20 gate (`expectedSeated`), then replace
`plan-play-v1` with `plan-play-v3`, so seating `split-play-v1` still needs that gate. The pure rule in
`support/seating-rule.ts` is unchanged.

## D-016 (Iteration 7): documents outside the planned list were corrected too
`docs/bid-model.md`, `docs/design.md` and `docs/implementation.md` also stated an old seated
strategy, so they were updated with the listed files. Historical results in them keep the composite
that was measured, worded as past.
