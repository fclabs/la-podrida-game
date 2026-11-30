# Iteration 2 — Persistence, service and HTTP plumbing

Commit: see `git log` (message `Spec 15: strip leader before storing, expose currentTrickLeader over HTTP`). BR-1504 base: 5269eea.

## Criteria
- VC-1518 PASS, VC-1519 PASS, VC-1520 PASS, retry path PASS: `pnpm exec vitest run tests/unit/state tests/unit/service tests/api` (42 files, 737 tests).
- Retried move and race-winner still 200 PASS: same command (existing tests, outcome unchanged).
- No-leak tests and leak oracle PASS: same command.
- `pnpm typecheck` PASS; `pnpm lint` PASS; `pnpm test` PASS (148 files, 2403 passed, 30 skipped); `pnpm test:sim` PASS (3605 tests).
- BR-1504 PASS: `git diff --name-only 5269eea..HEAD -- src app/api` lists only spec §7 files (adds `src/state/game-state-manager.ts` with this commit; `game-service.ts` untouched).

## Files
Added: `tests/unit/state/leader-strip.test.ts`, `tests/unit/service/legacy-log.test.ts`, `tests/unit/service/support/legacy-log-fixture.ts`, `tests/api/leader-http.test.ts`, `iterations/02-persistence-http.md`.
Changed: `src/state/game-state-manager.ts`, `scripts/smoke.ts` (retry comparison only), `tests/unit/service/support/service-fixtures.ts` (+`storedEvents`, `storedUpdate`), `tests/unit/service/{concurrency,full-game,get-update,submit}.test.ts`, `tests/api/submit-move.test.ts`, `CONTEXT.md`, `DECISIONS.md`. Deleted: none.

## Deviations
- Plan revised by the orchestrator mid-iteration: `scripts/smoke.ts` (retry step) and `tests/unit/scripts/smoke.test.ts` added to Touches after `pnpm test` failed 4 smoke tests (D-004). `smoke.test.ts` needed no change.
- Existing tests that compared retry/race/since results to fresh responses were adjusted via helpers (D-005).

## Gotchas
- Commits' `state.currentTrick.leader` exists in raw JSON; leader checks must inspect `events` only.
- `pnpm test` takes more than 2 minutes; run with a long timeout.

## For the next iteration
- Shapes: see CONTEXT.md Public interfaces. Stored events never carry `leader`; retry and race-winner 200s (and `?since`, 409) omit it, views always carry `currentTrickLeader`. The UI must fall back to the adopted view's `currentTrickLeader`.
- Old-log fixture: `tests/unit/service/support/legacy-log-fixture.ts`. BR-1504 base SHA: 5269eeacfdaabc8267438c7fd4aa5151d24f021d.
