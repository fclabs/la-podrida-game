# CONTEXT: spec 17 card-play model (rewritten each iteration)

## Current state

After Iteration 9 of 10. SEATING APPLIED (FR-1752): `GameService.createGame` seats `tree-bid-v1+plan-play-v1` on AI seats of `argentina-fidepo` (superseding spec 15 FR-1557); `spain-ludoteka`, `gamerules`, `mexico-bazas` stay `random`; stored games keep their stored names (a `tree-bid-v1` or `random` stored game still loads and plays; tested in `tests/unit/service/seat-strategy.test.ts`). RELEASE ORDERING (BR-1707): this seating commit must ship in a release AFTER the one containing Iteration 1's `playedTricks` field; `docs/deployment.md` already has the rollback-limit note. Operator must be told. Earlier state: `ROLLOUT_WORK = 600` is FINAL and frozen (BR-1701, D-013). The evaluation gate (FR-1751) is MET: `evaluation/eval-plays-default.txt`; so Iteration 9 (seating) proceeds. The engine records every completed trick of a hand in the optional `HandState.playedTricks`, and `runAiLoop` passes every AI decision a `PlayKnowledge` (`ctx.knowledge`), which `createAiPlayer` forwards as the 4th argument of `AIStrategy.choose`; existing strategies ignore it. The `to-bid-v1` play policy and composite strategy names (`<bid>+<play>`, e.g. `tree-bid-v1+to-bid-v1`) exist (Iteration 3). The pure card tracker and deal sampler exist (Iteration 4, `src/players/tracking/`). `plan-play-v1` (Monte-Carlo rollout play policy) is registered (Iteration 5). `pnpm simulate --strategy <name>` and sim-suite coverage of the composites exist (Iteration 6). `pnpm eval-plays` exists (Iteration 7). The full default evaluation, simulate ratio and golden file exist (Iteration 8). `STRATEGY_NAMES` is unchanged (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`).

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
| `tests/fixtures/plan-play-golden.json` | 50 recorded plan-play-v1 decisions (VC-1772), `{rolloutWork, decisions[]}` |
| `tests/unit/players/plan-play-golden.test.ts` | golden replay test (`plan-play-v1 golden decisions (VC-1772)`) |
| `tests/unit/support/plan-play-golden.ts` | `knowledgeFor` (rebuilds `PlayKnowledge` from stored data), `replayGolden`, `recordGolden` (regenerator) |
| `specs/17-card-play-model-plan-artifacts/evaluation/` | `eval-plays-default.txt` (default run), `simulate-ratio.txt` |
| `src/players/policies/plan-play.ts` | `ROLLOUT_WORK`, `rolloutBudget`, `scoreCandidates`, `scoreCandidatesWith` (test hook), `planPlayPolicy` (`plan-play-v1`) |
| `tests/unit/players/plan-play.test.ts` | VC-1740..VC-1746, VC-1714, VC-1712 final, VC-1710 with plan-play-v1 |
| `scripts/eval-plays.ts` | `pnpm eval-plays`: paired evaluation (see Public interfaces) |
| `tests/unit/scripts/eval-plays.test.ts` | VC-1750 interval/args/format, VC-1754 determinism, verdict logic |
| `scripts/simulate.ts` | `--strategy <name>` option: parsed in `parseOptions`, validated with `getStrategy`, set on every seat |
| `tests/sim/harness.ts` | `compositeStrategies(presetId)`, strategy-aware `simSeats/simInput/simSeed/playSimGame`, `defineSimTests` runs plain plus composite cells |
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
- Registry (src/players/registry.ts): `PLAY_POLICY_NAMES` = `['to-bid-v1', 'plan-play-v1']`, `getPlayPolicy(name)` (throws `UnknownStrategyError`), `getStrategy('<A>+<P>')` returns a cached composite named `<A>+<P>` (same object per name): first legal move a bid -> `A.choose(view, moves, rng, knowledge)`, else `P.choose(...)`, same rng. Invalid composites (unknown part, >1 `+`, empty part) throw `UnknownStrategyError` with the name; `createPlayers` propagates. A playing decision with `knowledge` undefined throws a plain `Error` (D-005). `STRATEGY_NAMES` unchanged; datagen `--strategies` rejects composites (it checks `STRATEGY_NAMES`).
- Tracker (`src/players/tracking`, import from `@/src/players/tracking`):
  `track(view: PlayerView, knowledge: PlayKnowledge): Tracker`; throws a plain `Error` if `knowledge.playedTricks === null` or `view.you === null`.
  `Tracker = { unseen: Card[]; known: Map<number, Card[]>; hidden: Map<number, number>; stock: number; voids: Map<number, Set<string>>; noTrump: Set<number>; sample(rng: Rng): Deal }`.
  `known`, `hidden`, `voids` have one entry per OTHER seat (not `view.you`); `known` is `[]` except the dealer's face-up trump card. `unseen` is in `buildDeck` order.
  `Deal = { hands: Map<number, Card[]>; stock: Card[]; relaxed: boolean }`; `hands` has every other seat, each hand = its `known` cards first, then drawn cards; `stock.length === tracker.stock`; every `unseen` card is in exactly one hand-draw or the stock.
  `sample` reads only `rng` (uses `rng.shuffle` once and `rng.int` per card per attempt); up to 50 constrained attempts, then an unconstrained one with `relaxed: true`. `sampleDeal(input, rng)` is the underlying function.
  Measured relaxed rate: 1 in 100,000 samples (2,000 recorded views x 50) = 0.001 %.
  With `rules.mustFollowSuit === false` no voids/noTrump are inferred (D-007).
- plan-play-v1 (src/players/policies/plan-play.ts):
  `ROLLOUT_WORK = 600` (exported const, FINAL since Iteration 8; frozen by BR-1701; was 4000 provisional). `rolloutBudget(L, R) = clamp(floor(ROLLOUT_WORK / (L*R)), 8, 128)`, pure (L legal cards, R = sum of `view.seats[].cardCount`).
  `scoreCandidates(view, moves, rng, knowledge): { scores: { move: LegalMove; mean: number }[]; samples: Deal[] }`: `scores` in `moves` order, `samples` the K shared deals (the only rng reads, inside `tracker.sample`). `planPlayPolicy.choose`: one move -> returned, no rng; `playedTricks === null` -> `to-bid-v1`; else the first move with the strictly highest mean.
  `scoreCandidatesWith(view, moves, rng, knowledge, rule)` is the test hook with an injectable per-seat rule (type `SeatRule = typeof chooseToBidCard`); the policy and `scoreCandidates` pass `chooseToBidCard`.
  Rollouts use only `knowledge.legalPlays`, `knowledge.trickWinner`, `knowledge.points`; bookkeeping rules in D-008.
  Measured cost (random-play 3/4/6-player argentina-fidepo games, mid-hand decisions with >= 2 legal moves): mean 1.4 / 1.5 / 1.8 ms, p95 1.9 / 2.0 / 2.3 ms, max 5.3 / 4.8 / 9.2 ms (Node 26, laptop). Measured at 4000; at 600 the default run reports p95 0.79-2.23 ms (6p: 1.13 argentina, 0.79 spain).
- eval-plays (scripts/eval-plays.ts): `runCli(args, io): number`; exports `COMPOSITES`, `playComposite(preset, name, players, games, seedPrefix): {madeRate[], pointsPerSeat[], decisionMs[]}`, `playCell`, `formatCell`, `verdict(cells): string[]`. No new stats helper: the paired interval is `pairedDifference(a, b): {mean, low, high}` exported by `scripts/eval-bids.ts` (sample sd, n-1, mean +- 1.96 sd/sqrt(n)); percentiles use `percentile` from `scripts/lib/stats.ts` (nearest rank). Timing: the script builds its own composite (same routing as the registry's) around the play policy and records `performance.now()` deltas of every play-policy `choose` call (single-move included); the clock exists only in the script. Decision ms is the LAST column of each composite row, so a diff mask is `sed -E 's/[0-9]+\.[0-9][0-9] \/ [0-9]+\.[0-9][0-9]$/T/'`. Measured runtime per cell, `--games 100` (laptop, 3 jobs running concurrently): argentina-fidepo 3p/4p/5p/6p = 220/168/119/90 s; spain-ludoteka = 82/84/71/54 s; total 887 s, so the defaults (1,000 games) take about 2.5 h.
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

- `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm test:sim` (Iterations 6, 11), `pnpm simulate`, `pnpm eval-bids`, `pnpm eval-plays`.
- `pnpm simulate [--preset <id>] [--players <n>] [--games <n>] [--seed <prefix>] [--strategy <name>]`: `--strategy` takes a plain or composite name; unknown -> one stderr line `simulate: Unknown AI strategy "<name>" ...`, exit 1, empty stdout; absent -> seats without `strategy` (`random`).
- `pnpm test:sim` now also runs, per preset and player count, 200 seeds (`SIM_SEEDS`) of `random+plan-play-v1` and (french-52 presets: argentina-fidepo, gamerules, mexico-bazas) `tree-bid-v1+plan-play-v1`; test names `<preset> <n>p <strategy> seed <i>`, seeds `sim-<preset>-<n>-<strategy>-<i>`; the first 10 seeds of each cell also check determinism and replay. Runtime: see `iterations/06-simulate-sim-suite.md`.
- `pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games g] [--seed-prefix p]` (defaults: both presets, 3,4,5,6, 1000, `eval-plays`). Invalid arguments: one stderr line `eval-plays: ...`, exit 1, empty stdout. Each cell's block is written to stdout as it finishes; after the tables: `gate: met|not met|not evaluated (partial run)` (FR-1751) and the FR-1753 line. Deterministic except the decision-time column.

## Known gaps

- `ROLLOUT_WORK = 600` is final and frozen. It is limited by NFR-1701 (simulate ratio 5.36 measured; ratio is about 19 at 4000, 6.8 at 1000, 4.5 at the K floor), not by decision time (p95 is far below 10 ms), so the policy runs with K near its floor of 8 for most mid-hand decisions. A stronger policy would need a cheaper rollout or a relaxed NFR-1701 (new spec).
- Gate MET (FR-1751), FR-1753 met (+3.2 pp at 5p). Seating (9), docs (10) pending.
- Golden file (`plan-play-golden.json`) must be regenerated only if the policy intentionally changes (new spec); regenerate with `recordGolden` in `tests/unit/support/plan-play-golden.ts`.
- `tree-bid-v1` supports only french-52 (FR-1555), so `spain-ludoteka` (spanish-40) runs only `random+plan-play-v1` in the sim suite.
- No test yet exercises `tableViewFor` / API responses with a hand that has `playedTricks`; existing API tests pass unchanged because views never expose it.
