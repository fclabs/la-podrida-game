# CONTEXT — Spec 15 table layout fixes

## Current state
- Base commit before iteration 1: `5269eeacfdaabc8267438c7fd4aa5151d24f021d` (use it for the BR-1504 diff).
- Iteration 1 done: the engine emits `leader` on every `card-played` event and builds `currentTrickLeader` on every table view; domain types, `GameEventSchema` and the HTTP `PlayerViewSchema` carry the fields.
- The service still hands engine events straight to `state.commit`, so stored commits currently CONTAIN `leader` until Iteration 2 strips it. Do not release between iterations 1 and 2.
- Not started: storage/service stripping (2), UI drop spots (3), UI leader mark (4), docs (5).

## File map
- `src/domain/types.ts`: `TableView.currentTrickLeader?: number | null`; `GameEvent` is `z.infer` of the schema (so `leader?` comes from the schema).
- `src/domain/schemas.ts`: `card-played` strict object has `leader: nonNegativeInt.optional()`.
- `src/engine/engine.ts`: `card-played` event pushed with `leader = trickWinner(hand.currentTrick.plays, hand.trumpSuit, next.rules.deck)` (plays include the new card). `trick-won` and flow unchanged.
- `src/engine/view.ts`: `currentTrickLeader` = `null` with no plays / game over, else `trickWinner(...)` over `currentTrick`.
- `app/api/_lib/schemas.ts`: `PlayerViewSchema` gains `currentTrickLeader: nonNegativeInt.nullable().optional()` (only change in `app/**`).
- No helper added; `src/engine/trick.ts` unchanged.
- Tests: new `tests/unit/engine/trick-leader.test.ts` (VC-1514..1517); schema cases appended to `tests/unit/domain/game-event-schema.test.ts`; view acceptance test in `tests/api/schemas.test.ts`.

## Public interfaces
- Event: `{ type: 'card-played', seat: number, card: Card, leader?: number }`; `leader` = seat currently winning the trick after that card (not `GameState.currentTrick.leader`, the opener).
- View: `TableView.currentTrickLeader?: number | null`; the engine always sets it (`null` when no plays, JSON `null`, never absent).
- HTTP `PlayerViewSchema` (strict): `currentTrickLeader` seat number, `null` or absent. `GameEventSchema` accepts events with or without `leader`; rejects negative or non-integer.
- `ENGINE_VERSION` unchanged.

## Conventions & invariants
- One trick rule: `trickWinner` in `src/engine/trick.ts` (BR-1502). The UI never computes the leader (BR-1501).
- `leader` is optional and must never be stored (BR-1503): enforced in Iteration 2.
- Stage files explicitly; no push/PR; no edits to `specs/*-frozen.md`.
- Tests that pin exact view keys or events: `view.test.ts` `TABLE_VIEW_KEYS` includes `currentTrickLeader`; `engine-apply.test.ts` uses `toMatchObject` for `card-played`.

## Commands
- `pnpm exec vitest run tests/unit/engine`
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm test:sim`

## Known gaps
- Stored commits contain `leader` until Iteration 2.
- `PlayerViewSchema` is not exported; its test goes through `PlayerUpdateResponseSchema`.
- UI, display model, CSS tokens and docs (`docs/development.md` §10, §14–17) not yet updated.
