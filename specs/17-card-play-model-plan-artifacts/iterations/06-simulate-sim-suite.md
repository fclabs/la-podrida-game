# Iteration 6: `simulate --strategy` and simulation suite

Commit: see the final report. Message: `Spec 17 iteration 6: simulate --strategy and sim-suite coverage for plan-play-v1`.

STATUS: COMPLETE.

## Criteria

| Criterion | Command / evidence | Result |
|---|---|---|
| VC-1755 composite | `pnpm simulate --games 5 --strategy tree-bid-v1+plan-play-v1` prints the four-line summary (exit 0); seats carry the strategy (`aiSeats` sets `strategy`; composite games are slower, 9.9 s vs 0.5 s for 5 games) | PASS |
| VC-1755 default | `pnpm simulate --games 5` unchanged (seats without `strategy`, `random`) | PASS |
| VC-1755 unknown | `pnpm simulate --games 5 --strategy nope 2>err >out; echo $?` -> exit 1; `wc -l err` = 1 (`simulate: Unknown AI strategy "nope" (known: ...)`); `wc -c out` = 0 | PASS |
| VC-1744, VC-1770 | `pnpm test:sim`: 5 files, 10,005 tests passed, 1,523 s test duration (25 min 23 s wall) | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (163 files passed, 2 skipped; 2,571 tests passed, 33 skipped) |

## What the sim suite runs now

`tests/sim/harness.ts` `defineSimTests(preset)` registers the existing cells unchanged, then the same cells again for each strategy in `compositeStrategies(preset)`:
- `random+plan-play-v1`: every preset (argentina-fidepo, spain-ludoteka, gamerules, mexico-bazas).
- `tree-bid-v1+plan-play-v1`: presets with the french-52 deck (argentina-fidepo, gamerules, mexico-bazas). `tree-bid-v1` supports only french-52 (FR-1555), so spain-ludoteka (spanish-40) is excluded (this matches the spec's FR-1744 wording).
Each cell = preset x player count x strategy, 200 seeds (`SIM_SEEDS` default), full per-move checks (invariants, scoreboard, card-conservation ledger, game-over); the first 10 seeds also run determinism and replay. Replay uses `createGame` + `applyMove` only, so it runs independent of the strategy. Seeds: `sim-<preset>-<n>-<strategy>-<i>`; existing seeds and test names unchanged. Count: 10,005 tests total.

Runtime: about 25 min wall for `pnpm test:sim` on a 10-core laptop (Node 26), about 4x the previous suite. `SIM_SEEDS=<n>` shrinks every cell. 200 seeds per cell was kept because FR-1744 requires it.

## Hands off

- Option `--strategy <name>` parsed in `parseOptions` in `scripts/simulate.ts`; validated by `getStrategy`; the error line is `simulate: <UnknownStrategyError message>`.
- Harness API: `simSeats/simInput/simSeed/playSimGame` take an optional strategy; `compositeStrategies(presetId)`.
- Cell list and runtime above.

## Files

Changed: `scripts/simulate.ts`, `tests/sim/harness.ts`, `CONTEXT.md`, this record. No `DECISIONS.md` entry (no ambiguity needing a choice beyond FR-1744's deck exclusion, recorded here).

## Deviations

None. No strategy behavior changed.

## For the next iteration

`tree-bid-v1+plan-play-v1` is slow (about 2 s per 3-player game); Iteration 8 retuning of `ROLLOUT_WORK` will change the sim-suite runtime proportionally. `pnpm test` does not include `tests/sim`.
