# CONTEXT: spec 15 bid model (rewritten each iteration)

## Current state

After Iteration 1 of 11. The heuristic strategies `baseline-v1` and `baseline-v1-tobid` exist and are registered next to `random`. Nothing else of spec 15 exists yet (no generator changes, no features, no Python project, no tree strategy, no `eval-bids`). `STRATEGY_NAMES` is `['random', 'baseline-v1', 'baseline-v1-tobid']`; `tree-bid-v1` is added only in Iteration 10. `game-service` still seats `random` everywhere.

Branch: `fedecasta-ai/ai-bid` (do not switch; never push).

## File map

| Path | Role |
|---|---|
| `src/players/strategies/baseline.ts` | `baseline-v1`, `baseline-v1-tobid`, `playMode`, `fnv1a32`, `winProbability`, `estimateTricks`, `BASELINE_V1`, `UnsupportedDeckError`, `chooseToBidPlay` |
| `src/players/registry.ts` | registers `random`, `baseline-v1`, `baseline-v1-tobid` |
| `tests/unit/players/baseline.test.ts` | VC-1500..1506, 1553, 1558 (baseline half), golden pins |
| `tests/unit/players/registry.test.ts` | `STRATEGY_NAMES` assertion updated |
| `specs/15-bid-model-plan-artifacts/` | this directory |

## Public interfaces

All exported from `src/players/strategies/baseline.ts`:

```ts
export const BASELINE_V1: Readonly<{ trumpBase: 0.1; trumpSpan: 0.9; offAce: 0.75; offKing: 0.4;
  offQueen: 0.2; jitterNoneBelow: 70; jitterMinusBelow: 85 }>;
export class UnsupportedDeckError extends Error {}           // name 'UnsupportedDeckError'
export function roundHalfUp(x: number): number;              // floor(x + 0.5)
export function rankValue(card: Card): number;               // 2..14; throws UnsupportedDeckError
export function winProbability(card: Card, trumpSuit: string | null): number;
export function estimateTricks(hand: readonly Card[], trumpSuit: string | null): number; // est of §7.1
export function fnv1a32(text: string): number;               // unsigned, UTF-8 bytes
export function playMode(gameId: string, handIndex: number, seat: number): 'natural' | 'to-bid';
export function chooseToBidPlay(view: PlayerView, moves: LegalMove[]): LegalMove; // for tree-bid-v1
export const baselineStrategy: AIStrategy;                   // name 'baseline-v1'
export const baselineToBidStrategy: AIStrategy;              // name 'baseline-v1-tobid'
```

How the strategies read the view: `view.yourHand` (also `cardsDealt` = its length at bid time), `view.trumpCard` (null = no trump), `view.gameId`, `view.handIndex`, `view.you`, `view.seats[view.you].bid/tricksWon`, `view.currentTrick` (led suit = `currentTrick[0].card.suit`). A decision is a bid iff `moves[0].move.type === 'bid'`. Both strategies call `rankValue` on every card of `yourHand` first (any non-french-52 card throws).

## Conventions & invariants

- Bid: exactly one `rng.int(0, 99)` per bid; card play draws no RNG.
- Strength in a trick: trump (200+) > led suit (100+) > other (0+), plus rank value; leading has no led suit, so non-trump cards compare by rank value across suits. Ties go to the first move in `legalMoves`.
- `baseline-v1` behavior is frozen (BR-1501): a change is `baseline-v2`.
- Core purity: `src/players` imports only `src/domain` (`TextEncoder`, `Math.imul` are globals).
- `fnv1a32`: offset 2166136261, prime 16777619, `Math.imul` then `>>> 0`.

## Commands

`pnpm typecheck && pnpm lint && pnpm test` (gate; `pnpm format` fixes prettier); `pnpm vitest run tests/unit/players/baseline.test.ts` (about 45 s, 1,000 games); `pnpm test:sim` (Iterations 6, 10, 11).

## Known gaps

Everything from Iteration 2 on. `docs/` not yet updated (Iteration 11).
