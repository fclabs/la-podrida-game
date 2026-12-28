# Context: spec 22 (`plan-play-v3`)

## Current state (after Iteration 5, end of release 1)
- `plan-play-v3` is registered and playable as `<bid>+plan-play-v3`. It is seated nowhere.
- **Invariant: the budget is frozen at `ROLLOUT_WORK_V3 = 320_000`** (the largest candidate; D-010).
  Do not change the constant, the policy's choices or the golden fixture. After release a different
  value is a new policy name.
- At the frozen value: decision p95 50.9 / 49.3 / 51.2 / 54.3 ms (3..6 players, limit 100); human
  move p95 249.6 ms (limit 500), max 622.5 ms.
- `pnpm eval-plays` has a head-to-head mode and parallel workers.
- `scripts/measure-move-time.ts` measures the human move time (NFR-2202). `GameService` takes an
  optional `aiStrategy`; the default seating is unchanged.
- **Gate run done, once: `gate: met (FR-2213)`** (`evaluation/gate.txt`, prefix `gate-h2h-v3`). Never
  rerun or edit it. Tuning evidence is in `evaluation/` too.
- `docs/deployment.md` §5 states the release order. No other `docs/` change yet (Iteration 7).
- Next: release 1 pull request. Iteration 6 (seating) starts only after the user confirms release 1
  is merged and deployed (BR-2207).

## File map
| Path | Content |
|---|---|
| `src/players/policies/plan-play-v3.ts` | The policy, its frozen budget constant and formula |
| `tests/unit/players/plan-play-v3-golden.test.ts` | VC-2215: 50 decisions replayed twice |
| `tests/unit/support/plan-play-v3-golden.ts` | Golden recorder and replay |
| `tests/fixtures/plan-play-v3-golden.json` | 50 decisions, both presets, 3..6 players |
| `<artifacts>/evaluation/tune-h2h-<W>.txt`, `move-time-<W>.txt` | Tuning evidence (VC-2217) |
| `<artifacts>/evaluation/gate.txt` | The gate run, verbatim (VC-2218) |
| `tests/unit/service/seating-gate-v3.test.ts`, `support/seating-rule-v3.ts` | VC-2219: seating v3 requires `gate: met` |
| `tests/unit/service/seating-gate.test.ts`, `support/seating-rule.ts` | Spec 20 rule; still pins the play part `plan-play-v1` |
| `src/players/policies/plan-play-v2.ts` | Shared scoring (`scoreCandidatesWith`, with an optional `budget`) and `rolloutV2Fast` |
| `src/players/policies/rollout-v2.ts` | The seat rule for imagined play |
| `src/players/tracking/` | `track(view, knowledge).sample(rng)` |
| `src/players/registry.ts` | `PLAY_POLICIES` (`plan-play-v3` follows `plan-play-v2`) |
| `src/service/game-service.ts` | `DEFAULT_AI_STRATEGY` (the seated composite) and `deps.aiStrategy` |
| `scripts/measure-move-time.ts` | Move-time harness (6 players, one simulated human, file store) |
| `tests/unit/service/ai-strategy-override.test.ts` | Default and injected seating per preset |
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

`game-service.ts`:
- `GameServiceDeps.aiStrategy?: string`: composite of `argentina-fidepo` AI seats (default
  `tree-bid-v5-hybrid+plan-play-v1`); other presets seat `random`. The service factory does not set it.

## Move time
```
pnpm tsx scripts/measure-move-time.ts [--games 20]
```
stdout: `games`, `samples`, `p50 ms`, `p95 ms`, `max ms`, `ROLLOUT_WORK_V3`, `node` (one per line);
stderr: each game's final scores. The budget is read from the constant in `plan-play-v3.ts`.
About 200 s for 20 games at the frozen budget.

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
- `pnpm tsx scripts/measure-move-time.ts` (about 200 s)
- `pnpm vitest run tests/unit/players` (about 6 minutes)
- `pnpm test` (about 6 minutes)
- `pnpm test:sim` (about 10 minutes; baseline before spec 22: 597 s wall; at the frozen budget: 595 s)

## Known gaps
- `plan-play-v3` is not seated (Iteration 6). Seating it must update the `plan-play-v1` pins in
  `seat-strategy.test.ts` and `seating-gate.test.ts`.
- NFR-2201 and NFR-2202 hold only on the reference machine.
