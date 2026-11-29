# Iteration 6: `tree-bid-v1` strategy (factory) and model walker

Commit: see the orchestrator report. Message: `Phase 15 (6/11): tree-bid-v1 strategy factory and model walker`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1550 (smoke pair, 200 predictions within 1e-9; float32 compare) | `pnpm vitest run tests/unit/players/bid-tree-model.test.ts` | PASS |
| VC-1554 (`features_version: 2`, missing `tree`, other bad files) | same | PASS |
| VC-1551 (bid = argmin on 200 views, rng spy 0 calls) | `pnpm vitest run tests/unit/players/tree-bid.test.ts` | PASS |
| VC-1552 / FR-1554 (forbidden dealer bid, legal, higher on tie) | same | PASS |
| VC-1553 tree part (`RO`, bid and play) | same | PASS |
| VC-1558 tree half (1,000 playing views equal `baseline-v1-tobid`) | same | PASS |
| Smoke games (20 per player count 3..6, ledger + invariants) | same | PASS |
| `pnpm test:sim` | `pnpm test:sim` | PASS (3,605 tests) |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (2,397 passed, 30 skipped) |

## Files

Added: `src/players/models/bid-tree-model.ts`, `src/players/strategies/tree-bid.ts`, `tests/unit/players/{bid-tree-model,tree-bid}.test.ts`, this record.
Changed: `CONTEXT.md`, `DECISIONS.md` (D-015, D-016). Registry, `STRATEGY_NAMES`, `game-service` untouched.

## Deviations

None. Layer rules did not constrain anything: `players` may import `zod` (CORE_EXTERNALS) and the module does no file I/O, so no rule or frozen file was edited.

## Gotchas

The model JSON is not imported from `src`; the module takes parsed JSON (Iteration 10 decides how the registry loads the committed file; `resolveJsonModule` is on in `tsconfig.json`, and importing a `.json` is not an external-module import for the layer rule, but verify with `pnpm lint` there). ESLint forbids unused `_`-prefixed destructuring; tests delete keys from a copy instead.

## For the next iteration

- Names: `parseBidTreeModel(json): BidTreeModel`, `walkTree(tree, features): number`, `createTreeBidStrategy(model): AIStrategy` (name `tree-bid-v1`), types `BidTreeModel`, `BidTree`, `BidTreeModelSchema`. Import paths `@/src/players/models/bid-tree-model` and `@/src/players/strategies/tree-bid`.
- Injection: `createTreeBidStrategy(parseBidTreeModel(JSON.parse(readFileSync(path, 'utf8'))))`. For `eval-bids --model <path>` do exactly this in the script; build seats with `createAiPlayer(seat, name, strategy)` (the registry only knows registered names; `createPlayers` cannot take an injected strategy).
- Tie rule: nearest legal bid to `clamp(pred + (calibration[String(D)] ?? 0), 0, D)`, ties to the HIGHER `tricks`; no rng calls; play via `chooseToBidPlay`.
- Pair list: `MODEL_FIXTURE_PAIRS` in `tests/unit/players/bid-tree-model.test.ts` (smoke only); Iteration 10 appends `['src/players/models/bid-tree-v1.json', 'tests/fixtures/bid-tree-predictions.json']`.
- Test helpers in `tests/unit/players/tree-bid.test.ts` (`viewOf(BidInput)`, `playRecording`, `constantModel`) are file-local; copy rather than import if needed.
- Smoke model has calibration keys 1..10; games use `createAiPlayer` with the strategy directly.
