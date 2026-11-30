# CONTEXT: spec 17 card-play model (rewritten each iteration)

## Current state

After Iteration 1 of 10. The engine records every completed trick of a hand in the optional `HandState.playedTricks`. Nothing else of spec 17 exists yet: no `PlayKnowledge`, no `to-bid-v1` / `plan-play-v1` policies, no composite strategy names, no tracker, no `eval-plays`. `STRATEGY_NAMES` is unchanged (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`).

Branch: `fedecasta-ai/ai-card-play-bid` (do not switch; never push).

## File map

| Path | Role |
|---|---|
| `src/domain/schemas.ts` | `HandStateSchema` (still `z.strictObject`) gains `playedTricks` (optional array of strict `{ winner, plays: TrickPlay[] }`), declared right after `lastTrick` |
| `src/domain/types.ts` | `HandState` is `z.infer<typeof HandStateSchema>`: `playedTricks?: { winner: number; plays: TrickPlay[] }[]` (no hand-written type) |
| `src/engine/engine.ts` | `dealHand` returns `playedTricks: []`; `applyMove` appends on trick completion (see Conventions) |
| `tests/unit/engine/played-tricks.test.ts` | VC-1700, VC-1701, VC-1771, VC-1773 |
| `tests/unit/domain/types.test.ts` | `ExpHandState` gained `playedTricks?` (type-equality pin) |
| `docs/deployment.md` | section 4 ends with the "Rollback limit (card-play model)" paragraph (BR-1707) |
| `specs/17-card-play-model.md`, `.review.md`, `-plan.md` | spec, review and plan (committed in Iteration 1) |
| `specs/17-card-play-model-plan-artifacts/` | this directory |

## Public interfaces

- `HandState.playedTricks?: { winner: number; plays: TrickPlay[] }[]` in play order; each element has the shape of `lastTrick`.
- Presence: `[]` after `dealHand` (new game and every next hand); one element per completed trick; absent on hands stored before this spec.

## Conventions & invariants

- Only `applyMove` (src/engine/engine.ts, trick-complete block) appends, in the same step that sets `hand.lastTrick`: `if (hand.playedTricks !== undefined) hand.playedTricks.push({ winner, plays: structuredClone(plays) })`. `plays` is a copy, so the element does not alias `lastTrick`.
- Legacy-absence rule (FR-1700): if the incoming hand has no `playedTricks` the field stays absent for the rest of that hand; the next hand is dealt by the engine and starts `[]`.
- The last trick of a hand is appended to the old hand, which is replaced by the next deal in the same `applyMove`; observers never see a full-length `playedTricks` for a finished hand.
- `src/engine/view.ts` does not copy `playedTricks` (views and API responses unchanged, BR-1706).
- Zod re-orders keys on parse; round-trip tests compare content, not bytes.
- Layer rule: `src/players` imports only `src/domain`. Determinism: no `Date`/`Math.random` in policies or tracker. Do not change `random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`.
- Prettier ignores `docs/` and `specs/` (`.prettierignore`, confirmed).

## Commands

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:sim` (Iterations 6, 11), `pnpm simulate`, `pnpm eval-bids`.
- `pnpm eval-plays` appears in Iteration 7.

## Known gaps

- Everything from Iteration 2 on (`PlayKnowledge`, policies, tracker, evaluation, seating, docs).
- No test yet exercises `tableViewFor` / API responses with a hand that has `playedTricks`; existing API tests pass unchanged because views never expose it.
