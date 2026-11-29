# Iteration 1 — Engine and domain contract

Commit: see `git log` (message `Spec 15: engine emits leader on card-played and currentTrickLeader on the view`). Base: 5269eea.

## Criteria
- VC-1514 PASS: `pnpm exec vitest run tests/unit/engine` (14 files, 345 tests).
- VC-1515 PASS: same command.
- VC-1516 PASS: same command (every prefix of random games, all presets, 2-6 seats, legacy and shipped rules).
- VC-1517 PASS: same command.
- Schema PASS: `GameEventSchema` with/without/invalid `leader` (`tests/unit/domain/game-event-schema.test.ts`); HTTP view accepts seat/null/absent and rejects invalid (`tests/api/schemas.test.ts`); type equality check passes under `pnpm typecheck`.
- `pnpm typecheck` PASS; `pnpm lint` PASS; `pnpm test` PASS (145 files, 2395 tests, 30 skipped); `pnpm test:sim` PASS (5 files, 3605 tests).

## Files
Added: `tests/unit/engine/trick-leader.test.ts`, the artifact files, the three spec 15 input files.
Changed: `src/domain/types.ts`, `src/domain/schemas.ts`, `src/engine/engine.ts`, `src/engine/view.ts`, `app/api/_lib/schemas.ts`, `tests/unit/engine/view.test.ts`, `tests/unit/engine/engine-apply.test.ts`, `tests/unit/domain/types.test.ts`, `tests/unit/domain/game-event-schema.test.ts`, `tests/api/schemas.test.ts`. Deleted: none.

## Existing expectations changed (and why)
- `view.test.ts`: `TABLE_VIEW_KEYS` gains `currentTrickLeader` (new view key).
- `engine-apply.test.ts`: exact `toEqual` on the first `card-played` event became `toMatchObject` (the event has the extra `leader`).
- `types.test.ts`: `ExpGameEvent` card-played gains `leader?: number`.

## Deviations
- Plan revised by the orchestrator after a blocked first attempt: `app/api/_lib/schemas.ts` (`PlayerViewSchema.currentTrickLeader`) moved into this iteration because its compile-time equality check and strict schema broke typecheck and ~105 API tests otherwise.
- No decision needed for a helper (D-001, D-002 recorded).

## Gotchas
- `PlayerViewSchema` is not exported; test via `PlayerUpdateResponseSchema`.
- Some presets reject some seat counts; the property test skips those.

## For the next iteration
- Field names: event `leader?: number`; view `currentTrickLeader?: number | null` (engine always sets it; HTTP schema `nonNegativeInt.nullable().optional()`, already done, so Iteration 2 must NOT redo it).
- The service still passes engine events straight to `state.commit`, so stored commits now contain `leader`; Iteration 2 must strip it. Do not release between 1 and 2.
- No helper was added. Commands that passed: the five above.
