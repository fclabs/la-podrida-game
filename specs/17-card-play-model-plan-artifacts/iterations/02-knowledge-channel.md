# Iteration 2: `PlayKnowledge` channel

Commit: see the final report (SHA recorded after commit). Message: `Spec 17 iteration 2: PlayKnowledge channel from AI loop to strategies`.

STATUS: COMPLETE.

## Criteria

| Criterion | Command | Result |
|---|---|---|
| VC-1702 | `pnpm vitest run tests/unit/service/ai-loop-knowledge.test.ts` (one human, two AI: AI contexts carry all §7.1 fields, human none; null/copy of `playedTricks`; engine wrappers) | PASS |
| VC-1703 | same file (serialized knowledge over every AI decision of a 4-seat game holds only cards that are in `playedTricks`); `grep -rnE "from '.*/(engine\|score\|service)" src/players` | PASS (no output) |
| VC-1704 | same file (random, baseline-v1, baseline-v1-tobid, tree-bid-v1: same move with/without a 4th arg over 100 decisions; stub strategy gets `ctx.knowledge`) | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS (160 files passed, 2 skipped; 2,519 tests passed, 33 skipped) |
| Artifacts | this record, `CONTEXT.md`, `DECISIONS.md` (D-003, D-004) | PASS |

## Hands off

- Fields: `playedTricks`, `deck`, `trumpSuit`, `rules{mustFollowSuit,mustTrumpWhenVoid,mustOvertrump,whenCannotOvertrump}`, `legalPlays(cards, trickPlays)`, `trickWinner(plays)`, `points(bid, tricks)`; type in `src/domain/types.ts`.
- Built in `buildKnowledge` in `src/service/ai-loop.ts`; AI seats only; `DecisionContext.knowledge?`.
- Stub in tests: `makeStubKnowledge(overrides?)` in `tests/unit/support/play-knowledge.ts`.

## Files

Added: `tests/unit/support/play-knowledge.ts`, `tests/unit/service/ai-loop-knowledge.test.ts`, this record.
Changed: `src/domain/types.ts`, `src/players/player.ts`, `src/players/ai-player.ts`, `src/service/ai-loop.ts`, `CONTEXT.md`, `DECISIONS.md`.

## Deviations

- Existing strategies needed no signature change: TypeScript accepts fewer parameters than `AIStrategy.choose`.
- `ai-loop.ts` imports `engine/play`, `engine/trick`, `score/formulas` (service layer, allowed).

## Gotchas

- `legalPlays` in knowledge ignores seat identity: the cards passed are the whole hand considered. It does not validate that `trickPlays` is consistent.
- `rules.mustFollowSuit` is always `true` in the schema; `mustBeatLedSuit` etc. are not in `PlayKnowledge` but are applied inside `legalPlays`.
- A `Player` can return `{type:'await'}` to stop the loop after recording a context (used by tests).

## For the next iteration

Iteration 3 adds registry composition and `to-bid-v1` using `PlayPolicy`; policies receive `ctx.knowledge` through `createAiPlayer` -> the composite strategy's 4th argument (it is `undefined` for contexts built outside `runAiLoop`, so a composite must handle or require it).
