# CONTEXT: spec 17 card-play model (rewritten each iteration)

## Current state

After Iteration 4 of 10. The engine records every completed trick of a hand in the optional `HandState.playedTricks`, and `runAiLoop` passes every AI decision a `PlayKnowledge` (`ctx.knowledge`), which `createAiPlayer` forwards as the 4th argument of `AIStrategy.choose`; existing strategies ignore it. The `to-bid-v1` play policy and composite strategy names (`<bid>+<play>`, e.g. `tree-bid-v1+to-bid-v1`) exist (Iteration 3). The pure card tracker and deal sampler exist (Iteration 4, `src/players/tracking/`). Not yet: `plan-play-v1`, `eval-plays`. `STRATEGY_NAMES` is unchanged (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`).

Branch: `fedecasta-ai/ai-card-play-bid` (do not switch; never push).

## File map

| Path | Role |
|---|---|
| `src/domain/schemas.ts` | `HandStateSchema` (still `z.strictObject`) gains `playedTricks` (optional array of strict `{ winner, plays: TrickPlay[] }`), declared right after `lastTrick` |
| `src/domain/types.ts` | `HandState` is `z.infer<typeof HandStateSchema>`: `playedTricks?: { winner: number; plays: TrickPlay[] }[]` (no hand-written type) |
| `src/domain/types.ts` | also `PlayKnowledge` and `DecisionContext.knowledge?` (Iteration 2) |
| `src/players/player.ts` | `AIStrategy.choose(view, moves, rng, knowledge?)`; new `PlayPolicy` interface (not yet registered) |
| `src/players/ai-player.ts` | `requestDecision` passes `ctx.knowledge` as the 4th argument |
| `src/service/ai-loop.ts` | `buildKnowledge(state)` (private) builds `PlayKnowledge`; set only when the seat's kind is `ai` |
| `tests/unit/support/play-knowledge.ts` | `makeStubKnowledge(overrides?)`: stub `PlayKnowledge` for tests (french-52, no trump, history `[]`, `legalPlays` = all cards, `trickWinner` = first play's seat, `points` = `bid===tricks ? 10+tricks : 0`) |
| `src/players/policies/to-bid.ts` | `cardStrength`, `chooseToBidCard` (pure rule), `toBidPolicy` (`to-bid-v1`) |
| `src/players/tracking/` | `track.ts` (`track`, `Tracker`), `sample.ts` (`sampleDeal`, `Deal`, `MAX_ATTEMPTS`), `index.ts` |
| `tests/unit/support/recorded-views.ts` | `recordMidHandViews(count, seed?)`: real mid-hand `{view, knowledge}` pairs |
| `tests/unit/players/tracking.test.ts` | VC-1720..VC-1724 |
| `src/players/registry.ts` | also `PLAY_POLICY_NAMES`, `getPlayPolicy`, composite parsing in `getStrategy` |
| `tests/unit/players/to-bid-composition.test.ts` | VC-1710..1713, VC-1730, VC-1731 |
| `tests/unit/support/record-decisions.ts` | `recordingStrategy(inner, onDecision)`: wraps a strategy and reports each `{view, moves, knowledge, chosen}` |
| `tests/unit/service/ai-loop-knowledge.test.ts` | VC-1702, VC-1703, VC-1704 |
| `src/engine/engine.ts` | `dealHand` returns `playedTricks: []`; `applyMove` appends on trick completion (see Conventions) |
| `tests/unit/engine/played-tricks.test.ts` | VC-1700, VC-1701, VC-1771, VC-1773 |
| `tests/unit/domain/types.test.ts` | `ExpHandState` gained `playedTricks?` (type-equality pin) |
| `docs/deployment.md` | section 4 ends with the "Rollback limit (card-play model)" paragraph (BR-1707) |
| `specs/17-card-play-model.md`, `.review.md`, `-plan.md` | spec, review and plan (committed in Iteration 1) |
| `specs/17-card-play-model-plan-artifacts/` | this directory |

## Public interfaces

- `HandState.playedTricks?: { winner: number; plays: TrickPlay[] }[]` in play order; each element has the shape of `lastTrick`.
- Presence: `[]` after `dealHand` (new game and every next hand); one element per completed trick; absent on hands stored before this spec.

- `PlayKnowledge` (final field list): `playedTricks: {winner, plays}[] | null`, `deck: DeckDefinition`, `trumpSuit: string | null`, `rules: { mustFollowSuit, mustTrumpWhenVoid, mustOvertrump, whenCannotOvertrump }`, `legalPlays(cards, trickPlays): Card[]`, `trickWinner(plays): number`, `points(bid, tricks): number`. Defined in `src/domain/types.ts`.
- Built per decision in `src/service/ai-loop.ts` (`buildKnowledge`), present for AI seats in every phase (bidding too), absent for human seats. `playedTricks` is a `structuredClone` of the hand's field, `null` when absent.
- `legalPlays` wraps `engine/play.legalPlays` on a synthetic one-seat hand built from the `cards` and `trickPlays` arguments (only `trumpSuit` is captured from the hand); `trickWinner` wraps `engine/trick.trickWinner`; `points` wraps `score/formulas.handPoints(rules.scoring, ...)`.
- Tests build a stub with `makeStubKnowledge` from `tests/unit/support/play-knowledge.ts`.
- `PlayPolicy.choose(view, moves, rng, knowledge)` in `src/players/player.ts`.
- To-bid rule (src/players/policies/to-bid.ts), pure, for rollouts of simulated seats:
  `chooseToBidCard(cards: readonly Card[], trickPlays: readonly TrickPlay[], trumpSuit: string | null, deck: DeckDefinition, bid: number, tricksWon: number): Card` (cards = the legal cards in legal-move order; first wins ties; no rng) and `cardStrength(card, trumpSuit, ledSuit, deck): number` (`tier*100 + rankIndex`, throws for a rank not in the deck). `toBidPolicy: PlayPolicy` named `to-bid-v1` wraps it using `view` bid/tricksWon of `view.you`.
- Registry (src/players/registry.ts): `PLAY_POLICY_NAMES` = `['to-bid-v1']` (Iteration 5 appends `'plan-play-v1'`), `getPlayPolicy(name)` (throws `UnknownStrategyError`), `getStrategy('<A>+<P>')` returns a cached composite named `<A>+<P>` (same object per name): first legal move a bid -> `A.choose(view, moves, rng, knowledge)`, else `P.choose(...)`, same rng. Invalid composites (unknown part, >1 `+`, empty part) throw `UnknownStrategyError` with the name; `createPlayers` propagates. A playing decision with `knowledge` undefined throws a plain `Error` (D-005). `STRATEGY_NAMES` unchanged; datagen `--strategies` rejects composites (it checks `STRATEGY_NAMES`).
- Tracker (`src/players/tracking`, import from `@/src/players/tracking`):
  `track(view: PlayerView, knowledge: PlayKnowledge): Tracker`; throws a plain `Error` if `knowledge.playedTricks === null` or `view.you === null`.
  `Tracker = { unseen: Card[]; known: Map<number, Card[]>; hidden: Map<number, number>; stock: number; voids: Map<number, Set<string>>; noTrump: Set<number>; sample(rng: Rng): Deal }`.
  `known`, `hidden`, `voids` have one entry per OTHER seat (not `view.you`); `known` is `[]` except the dealer's face-up trump card. `unseen` is in `buildDeck` order.
  `Deal = { hands: Map<number, Card[]>; stock: Card[]; relaxed: boolean }`; `hands` has every other seat, each hand = its `known` cards first, then drawn cards; `stock.length === tracker.stock`; every `unseen` card is in exactly one hand-draw or the stock.
  `sample` reads only `rng` (uses `rng.shuffle` once and `rng.int` per card per attempt); up to 50 constrained attempts, then an unconstrained one with `relaxed: true`. `sampleDeal(input, rng)` is the underlying function.
  Measured relaxed rate: 1 in 100,000 samples (2,000 recorded views x 50) = 0.001 %.
  With `rules.mustFollowSuit === false` no voids/noTrump are inferred (D-007).
- Tests build mid-hand views with `recordMidHandViews(count, seed?)` (tests/unit/support/recorded-views.ts): all-AI random games of `argentina-fidepo`, 3..6 players, capturing playing decisions with non-empty `playedTricks` via `recordingStrategy`. Hand-made views: cast a minimal `PlayerView` (see `makeView` in tracking.test.ts) plus `makeStubKnowledge`.
- Test helper: `recordingStrategy` in `tests/unit/support/record-decisions.ts`.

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

- `plan-play-v1` pending (Iteration 5): `PLAY_POLICY_NAMES` lacks it; composite names with it are unknown until then. `simulate --strategy` (6), `eval-plays` (7), seating (9), docs (10) pending.
- No test yet exercises `tableViewFor` / API responses with a hand that has `playedTricks`; existing API tests pass unchanged because views never expose it.
