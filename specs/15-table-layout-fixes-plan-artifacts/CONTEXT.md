# CONTEXT — Spec 15 table layout fixes

## Current state
- Base commit before iteration 1: `5269eeacfdaabc8267438c7fd4aa5151d24f021d` (BR-1504 diff base; also used in Iteration 2).
- Iteration 1 done (commit 1eaff29): the engine emits `leader` on every `card-played` event and builds `currentTrickLeader` on every table view; domain types, `GameEventSchema` and the HTTP `PlayerViewSchema` carry the fields.
- Iteration 2 done: stored commits never contain `leader`; create (201) and move (200) responses carry it; retry and race-winner 200s omit it; every view carries `currentTrickLeader`.
- Not started: UI drop spots (3), UI leader mark (4), docs (5).

## File map
- `src/domain/types.ts`: `TableView.currentTrickLeader?: number | null`; `GameEvent` is `z.infer` of the schema.
- `src/domain/schemas.ts`: `card-played` strict object has `leader: nonNegativeInt.optional()`.
- `src/engine/engine.ts`: `card-played` pushed with `leader = trickWinner(hand.currentTrick.plays, hand.trumpSuit, next.rules.deck)`.
- `src/engine/view.ts`: `currentTrickLeader` = `null` with no plays / game over, else `trickWinner(...)`.
- `app/api/_lib/schemas.ts`: `PlayerViewSchema` has `currentTrickLeader: nonNegativeInt.nullable().optional()`.
- `src/state/game-state-manager.ts`: `withoutLeader(events)` (private) used by `serializeCommit`, so create and commit write stripped bytes; the byte-equality retry check uses the same bytes. `create()` and `commit()` return the parsed, un-stripped commit.
- `src/service/game-service.ts`: unchanged. `createGame` and `submitMove` use the returned commit's events (with `leader`); retry (`isSameRequest`), `#resolveRace`, `getUpdate ?since` and `#missedEvents` use stored events (no `leader`).
- `scripts/smoke.ts`: `retry` step compares bodies after `withoutLeader` on both (helper local to the script).
- Tests: `tests/unit/engine/trick-leader.test.ts`; `tests/unit/state/leader-strip.test.ts`; `tests/unit/service/legacy-log.test.ts` (VC-1518) with fixture `tests/unit/service/support/legacy-log-fixture.ts` (`buildLegacyLog`, `stripLeader`); `tests/api/leader-http.test.ts` (VC-1519, VC-1520, retry); helpers `storedEvents`/`storedUpdate` in `tests/unit/service/support/service-fixtures.ts`.

## Public interfaces
- Event: `{ type: 'card-played', seat, card, leader?: number }`; `leader` = seat winning the trick after that card (not the opener).
- View: `currentTrickLeader?: number | null`; engine always sets it (`null` with no plays).
- Response bodies (all `PlayerUpdate`: `{ version, events, view, legalMoves }`, strict; 201 wraps it as `{ gameId, seat, seatToken, update }`):
  - 201 `POST /api/games`: `update.events` card-played events HAVE `leader`; `update.view.currentTrickLeader` set.
  - 200 `POST .../moves` (new move): card-played events HAVE `leader`; view has `currentTrickLeader`.
  - 200 `GET /api/games/{id}`: `events: []`; view has `currentTrickLeader`.
  - 200 `GET ...?since=N`, 409 `update.events`, retry 200, race-winner 200: events come from storage and have NO `leader`; view still has `currentTrickLeader`.
- Stored events never carry `leader`; retry and race-winner 200s omit it (FR-1513, A-4). Status codes unchanged.
- Old logs (no `leader`) validate with `CommitSchema` and replay identically (`replayGame` uses moves).

## Conventions & invariants
- One trick rule: `trickWinner` (BR-1502). The UI never computes the leader (BR-1501).
- `leader` is never stored (BR-1503), enforced only in `serializeCommit`.
- Tests comparing a retry/race/since result to a fresh response must go through `storedUpdate`/`storedEvents`.
- Stage files explicitly; no push/PR; no edits to `specs/*-frozen.md`.

## Commands
- `pnpm exec vitest run tests/unit/state tests/unit/service tests/api` (note: `pnpm vitest run` fails here)
- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:sim`
- BR-1504: `git diff --name-only 5269eea..HEAD -- src app/api`

## Known gaps
- A client that adopts a retry/race/since response sees events without `leader`; the UI must fall back to `view.currentTrickLeader` (Iteration 4, FR-1514).
- `PlayerViewSchema` is not exported; test via `PlayerUpdateResponseSchema`.
- UI, display model, CSS tokens and docs (`docs/development.md` §10, §14–17) not yet updated.
