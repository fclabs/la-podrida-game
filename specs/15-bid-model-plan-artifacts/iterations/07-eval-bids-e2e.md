# Iteration 7: `pnpm eval-bids` and end-to-end smoke test

Commit: see the orchestrator report. Message: `Phase 15 (7/11): pnpm eval-bids and end-to-end smoke test`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1560 (five-line block; identical on rerun) | `pnpm eval-bids --players 5 --games 200 --seed-prefix t --model tests/fixtures/smoke/bid-tree-smoke.json` twice, diff | PASS (smoke model: random 19.1 %, baseline-v1-tobid 54.2 %, tree 56.7 %, diff +2.5 pp CI [+1.7, +3.3]) |
| VC-1562 | `pnpm eval-bids --players 2` | PASS (`eval-bids: --players must be 3..6`, rc 1) |
| VC-1564 (other model changes only the tree line; file unchanged; missing path rc 1) | `pnpm vitest run tests/unit/scripts/eval-bids.test.ts`; `pnpm eval-bids --players 3 --games 5 --model nope.json` | PASS |
| VC-1563 e2e | `BID_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline` | PASS (about 10 s) |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (e2e skipped without the variable) |

`pnpm test:sim` not run (no strategy or tests/sim change).

## Files

Added: `scripts/eval-bids.ts`, `tests/unit/scripts/eval-bids.test.ts`, `tests/unit/pipeline/bid-model-smoke.test.ts`, this record.
Changed: `package.json` (`eval-bids` script), `CONTEXT.md`, `DECISIONS.md` (D-017, D-018).

## Deviations

The e2e test is gated (D-017) instead of "skip nothing", as the plan's CI clause instructs. The e2e uses `pnpm generate-data` with `--workers 1` and `--shard-size 10`.

## Gotchas

macOS `sed -i` needs a suffix argument; edit `package.json` with a script. ESLint `no-regex-spaces`: write `{2}` for double spaces in regexes. Tests that play 3 x 20 games need a timeout above vitest's 5 s default.

## For the next iteration

- CLI: `pnpm eval-bids [--players 3..6] [--games 5000] [--seed-prefix eval-bids] [--model <path>]`. Output per player count is the spec 7.8 block; with no `--players`, blocks for 3,4,5,6 joined by a blank line. Exported helpers in `scripts/eval-bids.ts`: `runCli`, `playTable`, `pairedDifference`, `evalBlock`.
- Default model path: `<repo>/src/players/models/bid-tree-v1.json`; missing gives `eval-bids: model not found: <absolute path>` rc 1. Iteration 9 must pass `--model <candidate>` (e.g. `.data/models/.../model.json` or the exported file) to evaluate before committing (FR-1564); Iteration 10 evaluates the committed default at 5,000 games per count.
- Timing: smoke eval of 3 x 200 games at 5 players is under 1 s; defaults (4 counts x 3 x 5,000 games) should take a few minutes; Iteration 10 should run it in the background.
- Gate variable: `BID_MODEL_E2E=1` for `tests/unit/pipeline`; the e2e takes about 10 s (4 generator runs, extract, train --smoke, export --smoke, load, play). Iterations 10/11 must run it with the variable.
- Template: the e2e uses a `run(cmd, args, cwd)` helper over `spawnSync` with array args and a temp dir cleaned in `finally`.
