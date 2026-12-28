# Context: spec 22 (`plan-play-v3`)

## Current state (after Iteration 2)
- `plan-play-v3` is registered and playable as `<bid>+plan-play-v3`. It is seated nowhere.
- Its budget `ROLLOUT_WORK_V3 = 10_000` is provisional until Iteration 4.
- `pnpm eval-plays` has a head-to-head mode and parallel workers.
- No move-time harness, golden fixture or `docs/` change yet.

## File map
| Path | Content |
|---|---|
| `src/players/policies/plan-play-v3.ts` | The policy, its budget constant and formula |
| `src/players/policies/plan-play-v2.ts` | Shared scoring (`scoreCandidatesWith`, with an optional `budget`) and `rolloutV2Fast` |
| `src/players/policies/rollout-v2.ts` | The seat rule for imagined play |
| `src/players/tracking/` | `track(view, knowledge).sample(rng)` |
| `src/players/registry.ts` | `PLAY_POLICIES` (`plan-play-v3` follows `plan-play-v2`) |
| `scripts/eval-plays.ts` | Both evaluation modes, gate lines, worker pool, CLI |
| `scripts/eval-plays-worker.ts` | Worker entry: one game per message (`runGameTask`) |
| `tests/unit/scripts/eval-plays.test.ts` | Evaluation tests, incl. VC-2210..2213 |
| `tests/unit/players/plan-play-v3.test.ts` | VC-2201..2208, VC-2216 |
| `tests/sim/spain-ludoteka.sim.test.ts` | Ends with the VC-2209 games (3p and 6p, one each) |
| `tests/unit/support/reference-rollout.ts` | Straightforward rollout oracle, reused for v3 |

## Public interfaces
`plan-play-v3.ts`:
- `ROLLOUT_WORK_V3: number`
- `rolloutBudgetV3(legal, remaining): number` = `clamp(floor(W / (legal × remaining)), 32, 2048)`
- `scoreCandidates(view, moves, rng, knowledge): CandidateScores` (`{ scores: {move, mean}[], samples: Deal[] }`)
- `planPlayV3Policy: PlayPolicy`

`scripts/eval-plays.ts`:
- `runCli(args, io, deps?: { workerEntry? }): Promise<number>` (async)
- Unchanged: `playComposite`, `playCell`, `formatCell`, `verdict`, `parseSixPlayerP95`, `essLine`, `compositesFor`
- New: `formatHeadToHeadCell`, `headToHeadVerdict(cells, bid, pair): string[]`, `HeadToHeadCell`,
  `HEAD_TO_HEAD_GATE`, `HEAD_TO_HEAD_GATE_GAMES`, `MODES`, `runGameTask`, `GameTask`, `WorkerReply`
- Flags: `--mode whole-table|head-to-head` (default `whole-table`), `--workers W` (default 1)

## Head-to-head
```
pnpm eval-plays --mode head-to-head --preset argentina-fidepo --bid tree-bid-v5-hybrid \
  --baseline plan-play-v1 --candidate plan-play-v3 --games 1000 --seed-prefix <p> [--players 3..6] [--workers W]
```
Output: one block per player count, a blank line after each, then the gate line (only for that bid and pair).
Format in `iterations/02-eval-head-to-head.md`.

## Conventions
- The list of `PLAY_POLICY_NAMES` is asserted literally in four tests: `registry`, `plan-play`,
  `play-models-shipped`, `to-bid-composition` (all under `tests/unit/players/`).
- Tests of unknown-name handling must not use a name a later step may register
  (`eval-plays.test.ts` uses `plan-play-v9`).
- `compositeStrategies` (sim harness) does not include v3 (cost, NFR-2204).
- `specs/` is excluded from prettier.

## Commands (prefix `source ~/.nvm/nvm.sh && nvm use 24 >/dev/null &&`)
- `pnpm typecheck && pnpm lint && pnpm test`
- `pnpm vitest run tests/unit/scripts` (about 80 s)
- `pnpm vitest run tests/unit/players` (about 6 minutes)
- `pnpm test` (about 6 minutes)
- `pnpm test:sim` (about 10 minutes; baseline before spec 22: 597 s wall; after Iteration 1: 595 s)

## Known gaps
- Budget not tuned; NFR-2201/2202 not measured.
- A larger budget in Iteration 4 makes the v3 tests slower (VC-2216 plays a whole game; VC-2209 two;
  one `eval-plays` test plays a head-to-head game with v3).
