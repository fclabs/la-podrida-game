# Iteration 6: seating

## Result
**Seated.** New `argentina-fidepo` games seat `tree-bid-v5-hybrid+plan-play-v3` on every AI seat.
The committed verdict is `gate: met`, NFR-2201/2202 hold at the frozen budget (Iteration 4), and the
user confirmed release 1 is merged and deployed (BR-2207). Other presets stay `random`.

## Criteria
| Criterion | Result | Command |
|---|---|---|
| VC-2219, BR-2206 | PASS | `pnpm test` (`seating-gate-v3.test.ts`: seated v3 with `gate: met`, other presets `random`) |
| typecheck | PASS | `pnpm typecheck` |
| lint | PASS on the tracked files | `pnpm lint` on a clean export of the index (see Gotchas) |
| test | PASS | `pnpm test`: 2,798 passed, 4 skipped; 357 s |

The first `pnpm test` run after seating failed on timeouts in tests that play whole default games;
they now inject a cheap strategy (D-014).

## Files
- `src/service/game-service.ts`: the default and its doc comments
- `tests/unit/service/`: `seat-strategy`, `seating-gate`, `create`, `ai-strategy-override` (real
  seated value); `full-game` (new default-game test); `secrets`, `submit`, `io-budget`,
  `support/service-fixtures` (`FAST_AI_STRATEGY`)
- `tests/unit/stats/stats.test.ts`, `tests/unit/scripts/helpers/in-process-fetch.ts`,
  `tests/api/support/api-fixtures.ts`: inject `FAST_AI_STRATEGY`
- Artifacts: `CONTEXT.md`, `DECISIONS.md`, this record

## Deviations
- Touched beyond the planned list: `ai-strategy-override.test.ts` (asserts the seated value) and the
  stats, scripts and fixture files above (timeouts).

## Gotchas
- `pnpm lint` fails in the working checkout on the untracked, local `.vercel/project.json`
  (prettier). It was left alone; lint passes on the tracked files.
- A default game with 5 AIs on v3 played to the end takes about 8 s.

## Decisions
D-014 and D-015 in `DECISIONS.md`.

## For the next iteration
- Documentation still says `plan-play-v1` is seated: `src/players/README.md`,
  `docs/card-play-model.md` (§1.1, §5 and §5.1 release order), `docs/bid-model.md` (intro and §9.x
  "Seated"), `docs/architecture.md` §"The bid AI" / "The card-play AI" (also "about 2 ms at most" per
  decision, no longer true: p95 about 50 to 55 ms), `docs/development.md` §"Seats" and §23.
- `docs/deployment.md` §5 already states the two-release order.
