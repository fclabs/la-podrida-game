# Frozen: Spec 17 — Card-play model: card tracking and rollout-based play for AI seats

Source: `specs/17-card-play-model.md` (plan `specs/17-card-play-model-plan.md`, review ledger `specs/17-card-play-model.review.md`)
Status: SHIPPED
Frozen: 2026-12-01
PR / commit: https://github.com/fclabs/la-podrida-game/pull/30 (`c5ea4df`). Gate evaluations: `specs/17-card-play-model-plan-artifacts/evaluation/`. Post-ship: the seated composite is `tree-bid-v3+plan-play-v1` (`tree-bid-v2+plan-play-v1` failed FR-1751; v3, retrained on plan-play data, passed), and `pnpm generate-data --strategies` now accepts composite names; see `docs/bid-model.md` §8 and `docs/card-play-model.md`.

## Purpose

Once a seat has bid, it wants the hand to score as many points as possible, which in the default game means taking exactly the bid. Today every AI seat plays its cards with one greedy rule (`chooseToBidPlay`, spec 15 §7.2): win while `tricksWon < bid`, lose once the bid is met, with the weakest card that beats the table or the strongest card that does not. The rule is memoryless. It does not know which cards have been played, which suits an opponent has shown void in, or how many tricks are left, so it leads aces it will need later and dumps cards it could have kept. This spec gives AI seats a card-play policy that tracks the cards, samples the opponents' hands consistent with what the seat has seen, and picks the card whose simulated outcome scores best. Card play is a separate, composable policy: any bid policy can be paired with any play policy, so each is measured on its own. The people who benefit are players of the default game (an opponent that keeps its bids more often) and developers (a paired evaluation that isolates card play).

## What it does

- The engine records `HandState.playedTricks` (`{winner, plays}[]`, appended with `lastTrick`, `[]` at deal); a stored mid-hand state without the field keeps it absent and tracking is off for that hand.
- `runAiLoop` gives every AI seat's `DecisionContext` a `knowledge: PlayKnowledge` (played tricks or `null`, deck, trump suit, rules, and engine-built `legalPlays`, `trickWinner`, `points`); human seats get none. It holds no hidden card; `src/players` imports nothing from `engine`, `score` or `service`.
- `AIStrategy.choose` takes an optional fourth `knowledge` argument; existing strategies ignore it and behave as before; `createAiPlayer` passes `ctx.knowledge`.
- `getStrategy('<bid>+<play>')` composes a `STRATEGY_NAMES` bid strategy with a `PLAY_POLICY_NAMES` play policy (bid decisions go to the bid strategy, all others to the policy, same `rng`); bad or malformed names throw `UnknownStrategyError`. `PLAY_POLICY_NAMES = ['to-bid-v1','plan-play-v1']`; `STRATEGY_NAMES` unchanged; `tree-bid-v1+to-bid-v1` plays move-for-move like `tree-bid-v1` (same for `baseline-v1-tobid`).
- The tracker `track(view, knowledge)` computes `unseen`, `known` (the trump card in the dealer's hand when the deciding seat is not the dealer), `hidden` counts, `stock`, suit `voids` and `noTrump` seats, and `sample(rng)` returns a deterministic `Deal` consistent with them (after 50 failed attempts, a `relaxed: true` deal that keeps hidden counts but ignores voids).
- `to-bid-v1` is the spec 15 §7.2 win/lose rule, deck-agnostic (strength = `tier × 100 + rankIndex`, tier 2 trump / 1 led / 0 other); identical to `baseline-v1-tobid` and `tree-bid-v1` play on `french-52`, never throws on `spanish-40`.
- `plan-play-v1` with ≥ 2 legal moves and known history draws `K = clamp(floor(ROLLOUT_WORK / (L × R)), 8, 128)` tracker samples, rolls out each legal card with every seat (the deciding seat included) playing `to-bid-v1` toward its public bid, scores the deciding seat's final tricks with `knowledge.points(bid, tricks)`, and returns the highest mean (ties to the first move). One legal move returns without reading `rng`; null history falls back to `to-bid-v1`; all `rng` reads happen inside `sample`; test hook `scoreCandidates` is exported.
- `pnpm eval-plays [--preset] [--players] [--games] [--seed-prefix]` plays paired whole-table games of one composite per run (`tree-bid-v1+to-bid-v1` vs `tree-bid-v1+plan-play-v1` for `argentina-fidepo`; `random+…` for `spain-ludoteka`), printing made-bid rate, points/seat/game, paired differences with 95 % CI (mean ± 1.96·sd/√g) and p50/p95 decision ms; deterministic except the timing percentiles.
- Gate (FR-1751): for each `argentina-fidepo` player count the points-difference CI lower end > 0 and the made-bid difference ≥ 0; `spain-ludoteka` is report-only. When met, `argentina-fidepo` AI seats are `<bid>+plan-play-v1`; other presets stay `random`; stored games keep their names.
- `pnpm simulate --strategy <name>` seats every AI with that (plain or composite, `getStrategy`-validated) strategy; default stays `random`.

## Public interfaces / data

### 7.1 Types (additions)

```ts
// src/domain/schemas.ts / types.ts
HandState.playedTricks?: { winner: number; plays: TrickPlay[] }[];

// src/domain/types.ts
interface PlayKnowledge {
  playedTricks: { winner: number; plays: TrickPlay[] }[] | null; // null: history unavailable
  deck: DeckDefinition;
  trumpSuit: string | null;
  rules: {
    mustFollowSuit: boolean;
    mustTrumpWhenVoid: boolean;
    mustOvertrump: boolean;
    whenCannotOvertrump: 'any-trump' | 'any-card';
  };
  legalPlays(cards: readonly Card[], trickPlays: readonly TrickPlay[]): Card[];
  trickWinner(plays: readonly TrickPlay[]): number;      // seat
  points(bid: number, tricks: number): number;           // handPoints under this game's scoring
}
DecisionContext.knowledge?: PlayKnowledge;               // set for AI seats

// src/players/player.ts
interface AIStrategy { name: string; choose(view, moves, rng, knowledge?): LegalMove }
interface PlayPolicy { name: string; choose(view, moves, rng, knowledge: PlayKnowledge): LegalMove }
```

### 7.2 Registry

`getStrategy(name)`: a plain name as before; `<A>+<P>` per FR-1710/1711. `PLAY_POLICY_NAMES` and `getPlayPolicy(name)` are exported from `src/players/registry.ts`. `SeatInfo.strategy` stores the composite name unchanged; the persisted `SeatInfo` schema does not change.

### 7.3 Tracker and test hook (module `src/players/tracking/`, `src/players/policies/plan-play.ts`)

`track(view, knowledge) → { unseen: Card[]; known: Map<seat, Card[]>; hidden: Map<seat, number>; stock: number; voids: Map<seat, Set<suit>>; noTrump: Set<seat>; sample(rng): Deal }`, where `Deal` maps each other seat to its full simulated hand and holds the stock, plus `relaxed: boolean`. Pure. `scoreCandidates(view, moves, rng, knowledge) → { scores: { move: LegalMove; mean: number }[]; samples: Deal[] }` is exported for tests.

(Not copied: §7.4 `eval-plays` output layout; read the source spec if needed.)

## Key decisions

- Card play is a separate composable policy, not baked into a bid strategy, so bid and play are measured independently (paired evaluation holds the bid fixed).
- Rollouts use the engine's exact `legalPlays`, `trickWinner` and the score engine's `handPoints` injected as functions in `PlayKnowledge`, built by `src/service/ai-loop.ts` (BR-1702): no second copy of the rules to keep in sync, and `src/players` stays free of engine imports.
- All seats are modeled as `to-bid-v1` toward their public bid in rollouts (BR-1705): bids are public, so it is the best cheap opponent model.
- Search effort depends only on `L` and `R`, never on a clock; all randomness comes from the seat's `rng` (BR-1703): games replay from seed and evaluations are reproducible.
- Only suit and trump voids are inferred, no rank bounds; the sampler is approximately uniform over consistent deals and falls back to a `relaxed` deal rather than failing.
- Sampled opponent hands exist only inside a decision and are never stored or exposed (BR-1704).
- `playedTricks` is one optional field on a strict-object schema (BR-1707): a build from before this spec cannot parse a state that contains it, so rolling back makes games that completed a trick since the deploy unreadable. Accepted; mitigated by releasing the field before the seating change; stated in `docs/deployment.md`.
- Seating is a release procedure gated by the evaluation, not a runtime check (FR-1752). A name once released never changes behavior (BR-1701); a change creates `plan-play-v2`.
- A Q bid model learns from the play style in its data: retrain it when the card-play policy changes (this is why `tree-bid-v3` exists).

## Known limits (still true at freeze)

- `plan-play-v1` p95 decision time ≤ 10 ms at 6 players; `pnpm simulate` with it ≤ 6× the time of `tree-bid-v1`; `pnpm eval-plays` at defaults ≤ 4 h; `package.json` dependencies unchanged.
- The evaluation is self-play (whole tables of one composite), not play against humans; gains there are evidence, not proof, against a human.
- `ROLLOUT_WORK` is fixed after the plan (renaming/retuning it is `plan-play-v2`).
- A game already in progress before the field existed has no history (`knowledge.playedTricks === null`) and `plan-play-v1` plays as `to-bid-v1` for it.
- `mustFollowSuit` is true in every preset, so not following always reveals a void.
- Only `argentina-fidepo` is seated with the composite; other presets keep `random`.

## Deliberately excluded

- Learned card play (training, datasets), a rule-based policy between `to-bid-v1` and `plan-play-v1`, rank-bound inference, non-`to-bid` opponent models, wall-clock-driven search.
- Changes to `PlayerView`, the HTTP API, the UI, engine rules/events, per-seat strategy selection, and heads-up (one tested seat vs baseline) evaluation.
