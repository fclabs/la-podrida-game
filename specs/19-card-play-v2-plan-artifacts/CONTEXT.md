# CONTEXT: card-play v2 (`plan-play-v2`)

## Current state
After Iteration 2. Done: artifact directory; pure `rollout-v2` seat rule (`chooseRolloutV2Card`, `isMaster`); pure importance weights and systematic resampling (`logWeight`, `resample`, `EPS`, `POOL_FACTOR`), each with tests. Not started: `plan-play-v2` policy (3), `eval-plays` flags (4), optimized rollout (5), gate + seating (6), docs (7). `plan-play-v1`, `to-bid-v1`, their goldens are untouched and must stay so (BR-1901).

## File map
- `src/players/policies/to-bid.ts`: `cardStrength`, `chooseToBidCard`, `toBidPolicy` (v1, frozen).
- `src/players/policies/plan-play.ts`: `ROLLOUT_WORK = 600`, `rolloutBudget`, `scoreCandidatesWith`, `scoreCandidates`, `planPlayPolicy` (v1, frozen). Rollout: each candidate on K shared deals, all seats follow the rule.
- `src/players/policies/rollout-v2.ts` (new, it. 1): `RolloutV2Context`, `isMaster`, `chooseRolloutV2Card`.
- `tests/unit/players/rollout-v2.test.ts` (new, it. 1).
- `src/players/tracking/weights.ts` (new, it. 2): `EPS`, `POOL_FACTOR`, `logWeight`, `resample`; re-exported from `tracking/index.ts`. Test: `tests/unit/players/weights.test.ts`.
- `src/players/tracking/{track,sample,index}.ts`: `track(view, knowledge)` -> `Tracker.sample(rng): Deal` (`{hands: Map<seat, Card[]>, stock, relaxed}`).
- `src/players/registry.ts`: `PLAY_POLICIES` Map, `PLAY_POLICY_NAMES`, `getPlayPolicy`, composite `<bid>+<play>`.
- `scripts/eval-plays.ts` (+ `tests/unit/scripts/eval-plays.test.ts`); `src/service/game-service.ts` seats `tree-bid-v3+plan-play-v1` for `argentina-fidepo` (~line 190), pinned by `tests/unit/service/seat-strategy.test.ts`; registry names pinned by `tests/unit/players/registry.test.ts`; v1 goldens in `tests/unit/players/plan-play-golden.test.ts` and `tests/unit/support/plan-play-golden.ts`.

## Public interfaces
```ts
// src/players/policies/rollout-v2.ts
export interface RolloutV2Context {
  readonly legal: readonly Card[];      // legal cards, legal-move order, non-empty
  readonly hand: readonly Card[];       // the seat's full hand
  readonly trickPlays: readonly TrickPlay[];
  readonly trumpSuit: string | null;
  readonly deck: DeckDefinition;
  readonly bid: number;
  readonly tricksWon: number;
  readonly playedIds: ReadonlySet<string>; // cardId of every card played so far incl. current trick
  readonly deckCards: readonly Card[];     // buildDeck(deck, players), deck order
}
export function isMaster(card: Card, hand: readonly Card[], playedIds: ReadonlySet<string>,
  deckCards: readonly Card[], deck: DeckDefinition): boolean;
export function chooseRolloutV2Card(ctx: RolloutV2Context): Card;
```
- Callers build `playedIds` (real history + rollout plays so far) and `deckCards` (`buildDeck(deck, players)`); the function reads nothing else (BR-1904). It does not know the stock/face-up trump: those count as unplayed (conservative).
- Tie order for R2 suits with equal hand counts: first in `deckCards` suit order (D-001); strength ties: first in `legal`.
```ts
// src/players/tracking/weights.ts (also exported from src/players/tracking)
export const EPS = 0.15;        // opponent-model noise
export const POOL_FACTOR = 4;   // M = POOL_FACTOR * K proposals
export function logWeight(deal: Deal, view: PlayerView, knowledge: PlayKnowledge, eps: number): number;
export function resample(proposals: readonly Deal[], logWeights: readonly number[], k: number, rng: Rng): { deals: Deal[]; ess: number };
```
- `logWeight` (spec 19 §7.2): sum of `ln((1-eps)[card==c*] + eps/|legal|)` over every opponent play in `knowledge.playedTricks` then `view.currentTrick` (current trick index = `playedTricks.length`; plays of `view.you` skipped). It NEEDS `knowledge.playedTricks` (null is treated as no completed tricks, so the caller must handle null history first), `view.currentTrick`, `view.seats[].bid` (null -> 0). `Deal.hands` is each opponent's CURRENT full hand; the hand at an earlier play is rebuilt by adding back that seat's cards from that trick on. Reads no rng; returns 0 when there are no observed opponent plays.
- `resample`: weights `exp(logw - max)` normalized; exactly ONE `rng.int(0, 2**30 - 1)` call (u = int / 2**30); point i = (u+i)/k; first proposal (generation order) with cumulative weight >= point, clamped to the last index; returns the k deals in point order (same object references, duplicates allowed) and `ess = (sum w)^2 / sum w^2` on the normalized pool (1..proposals.length), to be printed by the policy/eval later. Caller: draw `M = POOL_FACTOR*K` with `tracker.sample`, `logWeight` each, `resample(pool, lw, K, rng)`.
- Also: `PlayKnowledge` (`src/domain/types.ts`): `playedTricks | null`, `deck`, `trumpSuit`, `rules`, `legalPlays(cards, trickPlays)`, `trickWinner(plays)`, `points(bid, tricks)`. `Rng` = `int(min,max)` inclusive + `shuffle`. `buildDeck`, `cardId` in `src/domain/{decks,cards}.ts`.

## Conventions & invariants
- Never edit frozen specs, `to-bid.ts`, `plan-play.ts`, v1 goldens. No new npm `dependencies`. Node 24, pnpm 10 (local node is v26, only a warning).
- Card ids: rank token + suit letter (`AD`, `10S`). French-52 suits S,H,D,C.
- Prettier is enforced by `pnpm lint`; run `npx prettier --write <files>`.
- Tests: vitest under `tests/unit/**`, `@/` alias to repo root.

## Commands
`pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:sim`, `pnpm simulate --players 5 --games 1000 --strategy <name>`, `pnpm eval-plays …` (`DEFAULT_BID = 'tree-bid-v1'`, `DEFAULT_SEED_PREFIX = 'eval-plays'`, player counts 3..6; verdict lines `gate: met (FR-1751)` / `gate: not met (FR-1751; failing: …)` / `gate: not evaluated (partial run)` with ` [bid: <name>]` suffix for non-default bid), `pnpm bench-moves`. Focused: `pnpm vitest run tests/unit/players/rollout-v2.test.ts`.

## Known gaps
- `rollout-v2` and the weights are not wired anywhere yet; `plan-play-v2`, `--baseline/--candidate/--ablate` flags do not exist.
