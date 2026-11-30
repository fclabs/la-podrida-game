# Iteration 1: Artifacts and `HandState.playedTricks`

Commit: see the final report (SHA recorded after commit). Message: `Spec 17 iteration 1: record played tricks in HandState`.

STATUS: COMPLETE.

## Criteria

| Criterion | Command | Result |
|---|---|---|
| VC-1700 | `pnpm vitest run tests/unit/engine/played-tricks.test.ts` (3-player 3-card hand: length grows per trick, last element equals `lastTrick`, next hand `[]`) | PASS |
| VC-1701 | same file (legacy hand without the field: absent after tricks, game reaches `game-over`) | PASS |
| VC-1773 | same file (parses with and without; extra key on hand and in a played trick rejected; `docs/deployment.md` contains "Rollback limit" and `playedTricks`) | PASS |
| VC-1771 | same file (legacy mid-hand state through `putJson`/`getJson` with `GameStateSchema`, content unchanged) plus the existing API and storage suites in `pnpm test` | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (159 files passed, 2 skipped; 2,510 tests passed, 33 skipped) |
| Artifacts | this record, `CONTEXT.md`, `DECISIONS.md` (D-001, D-002) | PASS |

## Hands off

- Field: `playedTricks?: { winner: number; plays: TrickPlay[] }[]` in `HandStateSchema` (`src/domain/schemas.ts`, after `lastTrick`); type `HandState` is inferred from the schema (`src/domain/types.ts`).
- Appender: `applyMove` in `src/engine/engine.ts`, trick-complete block, same step as `hand.lastTrick`. `dealHand` sets `[]`.
- Legacy rule: absent in, absent out for the rest of that hand.
- Tests: `tests/unit/engine/played-tricks.test.ts`.

## Files

Added: `tests/unit/engine/played-tricks.test.ts`, `specs/17-card-play-model-plan-artifacts/{CONTEXT,DECISIONS}.md`, this record. Committed from untracked: `specs/17-card-play-model.md`, `specs/17-card-play-model.review.md`, `specs/17-card-play-model-plan.md`.
Changed: `src/domain/schemas.ts`, `src/engine/engine.ts`, `docs/deployment.md`, `tests/unit/domain/types.test.ts` (one line: `ExpHandState` gets the optional field).

## Deviations

- `tests/unit/domain/types.test.ts` expectation updated minimally (type-equality pin of `HandState`).
- `.prettierignore` already covered `docs/` and `specs/`; unchanged.
- `src/domain/types.ts` unchanged: `HandState` is inferred from the schema.

## Gotchas

- The last trick of a hand is appended and then the hand is replaced by the next deal in the same `applyMove`, so a test cannot observe a full-length list at the end of a hand.
- Zod parse re-orders keys; do not compare serialized bytes.
- `view.ts` does not expose `playedTricks`.

## For the next iteration

Iteration 2 reads `state.hand.playedTricks` (copy it, or `null` when `undefined`) in `src/service/ai-loop.ts` to build `PlayKnowledge`. A test helper `makeHand` (tests/unit/engine/helpers.ts) does not set the field, so hand-built hands model legacy hands.
