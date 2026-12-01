# Spec 17 — Card-play model: card tracking and rollout-based play for AI seats

Status: READY (review-spec: discovery, delta, readiness; ledger in `17-card-play-model.review.md`)
Parents: `specs/04-players-frozen.md` (players, strategies, `runAiLoop`, BR-401..404), `specs/02-engine-frozen.md` (engine, `legalPlays`, `HandState`), `specs/07-game-service-frozen.md` (seat creation), `specs/15-bid-model.md` (`baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`, `pnpm eval-bids`, FR-1557, BR-1501). Frozen specs are never edited; this spec supersedes stated behavior only where it says so. Requirement numbers use the 17xx range; parent requirements are cited as "per spec NN FR-xxx".

## 1. Purpose

Once a seat has bid, it wants the hand to score as many points as possible, which in the default game means taking exactly the bid. Today every AI seat plays its cards with one greedy rule (`chooseToBidPlay`, spec 15 §7.2): win while `tricksWon < bid`, lose once the bid is met, with the weakest card that beats the table or the strongest card that does not. The rule is memoryless. It does not know which cards have been played, which suits an opponent has shown void in, or how many tricks are left, so it leads aces it will need later and dumps cards it could have kept. This spec gives AI seats a card-play policy that tracks the cards, samples the opponents' hands consistent with what the seat has seen, and picks the card whose simulated outcome scores best. Card play is a separate, composable policy: any bid policy can be paired with any play policy, so each is measured on its own. The people who benefit are players of the default game (an opponent that keeps its bids more often) and developers (a paired evaluation that isolates card play).

## 2. Scope

**In**

- Public hand history in the game state (`HandState.playedTricks`), and a `PlayKnowledge` object that the AI loop hands to AI seats: the played tricks, the deck, the trump suit, the play rules and the engine's own pure functions (`legalPlays`, `trickWinner`, `handPoints`).
- A card tracker: unseen cards, known cards, per-seat hidden-card counts, void inference, and a sampler of deals consistent with what the seat has seen.
- Two play policies: `to-bid-v1` (the spec 15 §7.2 rule, deck-agnostic) and `plan-play-v1` (Monte-Carlo rollouts on tracker samples).
- Composite strategy names `<bid>+<play>` (e.g. `tree-bid-v1+plan-play-v1`) resolved by the registry.
- `pnpm eval-plays`: paired evaluation of play policies with the bid policy held fixed, `argentina-fidepo` (gated) and `spain-ludoteka` (report-only).
- A `--strategy` option for `pnpm simulate`.
- Seating `tree-bid-v1+plan-play-v1` in `argentina-fidepo` games, only after the evaluation gate passes (FR-1752).
  - Note (2026-12-01): the seated composite is `tree-bid-v3+plan-play-v1` (`tree-bid-v2+plan-play-v1` failed the gate; `tree-bid-v3`, retrained on plan-play data, passed it, see `docs/bid-model.md` §8).

**Out**

- Learning the card play (training, datasets). The policy is hand-written search.
- A rule-based play policy between `to-bid-v1` and `plan-play-v1` (deferred: reconsidered only if the rollout policy fails its gate, FR-1752).
- Changing bidding, `random`, `baseline-v1`, `baseline-v1-tobid` or `tree-bid-v1` (BR-1701).
- Composite names in the data generator: `pnpm generate-data --strategies` keeps accepting plain names only (`STRATEGY_NAMES`).
  - Note (2026-12-01): `pnpm generate-data --strategies` has accepted composite names (`<bid strategy>+<play policy>`) since the v3 bid-model retraining change; the line above describes this spec's original scope.
- Changing `PlayerView`, the HTTP API, the UI or the engine's rules and events. `buildPlayerView` is untouched.
- Rank-bound inference (for example "this seat played a low card of the led suit although it had to beat the table, so it holds nothing higher"). Only suit voids and trump voids are inferred (FR-1721).
- Modeling opponents as anything other than `to-bid` players (BR-1705).
- Seating the composite in any preset other than `argentina-fidepo`; per-seat strategy selection in the UI or API.
- Heads-up evaluation (one tested seat against baseline seats); the evaluation plays whole tables of one composite, so it measures self-play, not play against humans (§9).
- Wall-clock-driven search depth (BR-1703).

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Developer | Runs `pnpm eval-plays`, `pnpm simulate`, the tests | Registers policies, reads results |
| AI player | A seat whose `strategy` is a plain name or a composite name | Chooses among `legalMoves` using its own view and `PlayKnowledge` |
| Human player | Seat 0 | Unchanged; plays against the new AI |

## 4. Functional requirements

Priorities: **M** Must · **S** Should.

### 4.1 History and knowledge

- **FR-1700 (M)** Given a hand starts, when the engine deals it, then `HandState.playedTricks` is `[]`; given a trick completes, then `{ winner, plays }` (the same shape as `lastTrick`, plays in play order) is appended to `playedTricks` in the same step that sets `lastTrick`. Given a hand state that has no `playedTricks` (a game stored before this spec, in a hand already in progress), when a trick completes, then the field stays absent (tracking is never started mid-hand). The field is optional in `HandStateSchema`; every other schema, event and `lastTrick` behavior is unchanged.
- **FR-1701 (M)** Given an AI seat is to act, when `runAiLoop` builds its `DecisionContext`, then the context carries `knowledge: PlayKnowledge` (§7.1): `playedTricks` (a copy of `HandState.playedTricks`, or `null` when the field is absent), `deck` (the rule set's `DeckDefinition`), `trumpSuit`, `rules` (`mustFollowSuit`, `mustTrumpWhenVoid`, `mustOvertrump`, `whenCannotOvertrump`), `legalPlays(cards, trickPlays)`, `trickWinner(plays)` and `points(bid, tricks)`, the last three built from the engine's `legalPlays`, `trickWinner` and the score engine's `handPoints` for this game's rules. For a human seat the field is omitted.
- **FR-1702 (M)** Given `AIStrategy.choose(view, moves, rng, knowledge?)` and the new `PlayPolicy.choose(view, moves, rng, knowledge)`, when an existing strategy (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`) is called, then it ignores the fourth argument and behaves exactly as before this spec; and `createAiPlayer`'s `requestDecision` passes `ctx.knowledge` as the fourth argument.
- **FR-1703 (M)** Given any `PlayKnowledge`, when it is serialized, then it contains no card of any hand (not the seat's own, not another seat's) other than the cards that appear in `playedTricks` and in the `trickPlays` passed to its functions; and `src/players` imports nothing from `engine`, `score` or `service` (BR-1702).

### 4.2 Composition

- **FR-1710 (M)** Given `getStrategy('<A>+<P>')` where `<A>` is a name in `STRATEGY_NAMES` and `<P>` is a name in `PLAY_POLICY_NAMES`, when it is called, then it returns a strategy named `<A>+<P>` that answers a decision whose first legal move is a bid with `<A>.choose(view, moves, rng, knowledge)` and any other decision with `<P>.choose(view, moves, rng, knowledge)`, using the same `rng` for both.
- **FR-1711 (M)** Given a name containing `+` whose left part is not in `STRATEGY_NAMES`, whose right part is not in `PLAY_POLICY_NAMES`, that has more than one `+`, or that has an empty part, when `getStrategy` is called, then it throws `UnknownStrategyError` whose message contains the offending name; `createPlayers` propagates it.
- **FR-1712 (M)** Given `PLAY_POLICY_NAMES`, when read, then it is `['to-bid-v1', 'plan-play-v1']`; `STRATEGY_NAMES` is unchanged by this spec (plain names only, so the data generator is unchanged); and a plain name behaves exactly as before.
- **FR-1713 (M)** Given `argentina-fidepo` (`french-52`), when 200 seeded games per player count (3..6) are played with all seats `tree-bid-v1+to-bid-v1`, and again with all seats `tree-bid-v1`, then every move is identical. The same holds for `baseline-v1-tobid` and `baseline-v1-tobid+to-bid-v1`.
- **FR-1714 (M)** Given a playing decision under `plan-play-v1` for a seat with a single legal move, when it chooses, then it returns that move without reading `rng`.

### 4.3 Card tracker

The tracker is a pure function of `(view, knowledge)` for the deciding seat, defined when `knowledge.playedTricks` is not `null`. Let `played` = every card in `playedTricks` and in `view.currentTrick`.

- **FR-1720 (M)** Given a view and its knowledge, when the tracker runs, then `unseen` = `buildDeck(knowledge.deck, players)` minus `view.yourHand`, minus `played`, minus `view.trumpCard` (when not `null`). Given `view.trumpCardInDealerHand`, a dealer other than the deciding seat, and the trump card not in `played`, then `known[dealer]` = `[trumpCard]`; every other seat's `known` is `[]`.
- **FR-1721 (M)** Given a seat that played a card of a suit other than the suit led (in `playedTricks` or in `currentTrick`), when the tracker runs, then `voids[seat]` contains the led suit. Given in addition a trump suit, `rules.mustTrumpWhenVoid`, a non-trump led suit, and that the seat played a non-trump card, then `noTrump` contains the seat, unless a trump was already on the table before the seat played and `rules.mustOvertrump` is true and `rules.whenCannotOvertrump` is `'any-card'` (the seat may then hold trumps it was allowed not to play). A seat that followed suit adds no constraint.
- **FR-1722 (M)** Given the tracker's output, when read, then for every other seat `hidden` = that seat's `cardCount` minus `|known|`, and `stock` = `|unseen| − Σ hidden` (≥ 0), the number of unseen cards that were never dealt.
- **FR-1723 (M)** Given `sample(rng)`, when called, then it returns a `Deal`: for every other seat its `known` cards plus `hidden` cards drawn from `unseen`, and the rest of `unseen` as the stock, such that a seat holds no card of a suit in its `voids` and no trump when it is in `noTrump`. One attempt assigns the cards of `unseen` in a random order, each to a random seat that still has room and is allowed the card, or to the stock; an attempt that reaches a card nobody may take fails. Given 50 failed attempts, then `sample` returns an assignment built the same way with `voids` and `noTrump` ignored (the `hidden` counts still hold) and `relaxed: true`. `sample` reads only `rng`.
- **FR-1724 (M)** Given the same `(view, knowledge, rng state)`, when `sample` runs twice, then the results are identical.

### 4.4 `to-bid-v1`

- **FR-1730 (M)** Given a playing decision, when `to-bid-v1` chooses, then it applies the `win` rule while `tricksWon < bid` and the `lose` rule otherwise (spec 15 §7.2, FR-1502), where a card's strength is `tier × 100 + rankIndex` with `tier` 2 for trump, 1 for the led suit, 0 otherwise, `rankIndex` the position of its rank counting from the lowest rank of `knowledge.deck.ranksHighToLow`, and ties broken by legal-move order.
- **FR-1731 (M)** Given 200 seeded `argentina-fidepo` games per player count, when all seats are `baseline-v1-tobid` and, separately, `tree-bid-v1`, then the card `to-bid-v1` chooses at each decision equals the card those strategies choose; given `spanish-40` hands, then it never throws and always returns a legal move.

### 4.5 `plan-play-v1`

- **FR-1740 (M)** Given a playing decision with at least two legal moves and `knowledge.playedTricks` not `null`, when `plan-play-v1` chooses, then it draws `K` samples from the tracker (FR-1723), and for each legal card and each sample it plays the card, then plays out the rest of the hand with every seat (the deciding seat included) following the `to-bid-v1` rule toward its public `bid` (BR-1705), takes the deciding seat's final `tricks`, and scores it with `knowledge.points(bid, tricks)`. The same `K` samples are used for every candidate card. It returns the card with the highest mean score; ties go to the first move in `moves`.
- **FR-1741 (M)** Given `K = clamp(floor(ROLLOUT_WORK / (L × R)), 8, 128)` where `L` is the number of legal cards, `R` is the number of cards still to be played in the hand by all seats, and `ROLLOUT_WORK` is a constant in the source, when a decision is made, then `K` depends only on `L` and `R`; the policy reads no clock (BR-1703).
- **FR-1742 (M)** Given the same `(view, moves, rng state, knowledge)`, when `plan-play-v1` chooses twice, then the moves are identical, and all reads of `rng` happen inside `sample`.
- **FR-1743 (M)** Given `knowledge.playedTricks === null`, when `plan-play-v1` chooses, then it plays exactly as `to-bid-v1` for that decision.
- **FR-1744 (M)** Given any state, when `plan-play-v1` chooses, then the move belongs to `legalMoves`; over 200 seeded games per player count (3..6) in each preset, with every seat `tree-bid-v1+plan-play-v1` (`random+plan-play-v1` for `spain-ludoteka`), every game ends in `game-over` with card conservation (the checks of spec 04's simulation suite).
- **FR-1745 (M)** Given the test hook `scoreCandidates(view, moves, rng, knowledge)` (§7.3), when it is called, then it returns each legal move with its mean score and the samples it used, and `plan-play-v1`'s choice is the first top-scoring move of that result.

### 4.6 Evaluation, simulate and seating

- **FR-1750 (M)** Given `pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players n] [--games g] [--seed-prefix p]` (defaults: both presets; 3,4,5,6 in turn; 1,000 games each; prefix `eval-plays`), when it runs, then for each (preset, player count) it plays the same `g` seeded games with every seat set to one composite and prints, per composite: made-bid rate, average points per seat per game, the paired difference of each against the baseline composite for both metrics with a 95 % confidence interval, and p50 and p95 decision time (ms) of the play policy's `choose` calls (single-legal-move calls included). The composites are `tree-bid-v1+to-bid-v1` and `tree-bid-v1+plan-play-v1` for `argentina-fidepo` (baseline `tree-bid-v1+to-bid-v1`), and `random+to-bid-v1` and `random+plan-play-v1` for `spain-ludoteka` (baseline `random+to-bid-v1`, because the bid model is `french-52` only). The paired difference is computed per game: for each game, the composite's metric minus the baseline's on the same seed (made-bid rate = made bids ÷ seat-hands of that game; points = mean points per seat of that game); the interval is mean ± 1.96 × sd / √g. Invalid arguments print one stderr line and exit 1 with nothing on stdout.
- **FR-1751 (M)** Given the evaluation at the defaults, when it finishes, then the gate is met iff for each of the four `argentina-fidepo` player counts the paired points difference of `plan-play-v1` has its lower interval end above 0, and its paired made-bid difference has a point estimate ≥ 0. The `spain-ludoteka` cells are reported and never block (they cover no seating).
- **FR-1753 (S)** Given the same evaluation, when it finishes, then for 5 players in `argentina-fidepo` the made-bid difference of `plan-play-v1` against the baseline is at least +1.5 percentage points.
- **FR-1752 (M)** Given FR-1751 is met on the committed code, when `game-service` creates AI seats for `argentina-fidepo`, then their `strategy` is `tree-bid-v1+plan-play-v1` (superseding spec 15 FR-1557 for that preset); given FR-1751 is not met, then the seating stays `tree-bid-v1`, this spec is complete with the policy shipped and unseated, and a rule-based play policy or `plan-play-v2` is a new spec (BR-1701). Other presets keep `random`. A game stored before the change keeps its stored strategy names and still plays. This is a release procedure, not a runtime check. The seating change ships in a release after the one that adds `playedTricks` (BR-1707).
- **FR-1754 (M)** Given a fixed `--seed-prefix`, when the evaluation runs twice, then every number except the decision-time percentiles is identical.
- **FR-1755 (M)** Given `pnpm simulate --strategy <name>`, when it runs, then every AI seat has that `strategy` (a plain or composite name, validated by `getStrategy`); without the option the seats are unchanged (`random`); an unknown name prints one stderr line and exits 1 with nothing on stdout.

## 5. Business rules

- **BR-1700** The policies choose only among `legalMoves`, change no rule, event or score, and never change `random`. Rationale: the engine stays proven by spec 04's suite.
- **BR-1701** A strategy or play-policy name, once released, never changes behavior (per spec 15 BR-1501). A change creates `plan-play-v2`. Rationale: stored games and results name the policy that played them.
- **BR-1702** `src/players` imports only from `src/domain` (per spec 04 BR-401). The engine's `legalPlays` and `trickWinner` and the score engine's `handPoints` reach the policies only as functions in `PlayKnowledge`, built by `src/service/ai-loop.ts`. Rationale: rollouts then use the engine's exact rules, with no second copy to keep in sync.
- **BR-1703** AI choices are deterministic: a policy draws only from the seat's `rng`, never from a clock, `Math.random` or global state. The amount of search depends on `L` and `R` (FR-1741), never on elapsed time. Rationale: games replay from seed and events (spec 04), and evaluations are reproducible.
- **BR-1704** A policy uses only information the seat has: its own hand, the public table, the public history and the public rules. Sampled opponent hands exist only inside a decision and are never stored or exposed. Rationale: a seat that read another hand would cheat.
- **BR-1705** In rollouts every seat plays the `to-bid-v1` rule toward its public bid. Rationale: bids are public, so "plays toward its bid" is the best cheap model of an opponent; richer opponent models are out of scope.
- **BR-1706** The new state field and the knowledge channel are additive for old data: games already stored, the HTTP API responses and the UI render unchanged.
- **BR-1707** `HandStateSchema` is a strict object, so a build from before this spec cannot parse a stored state that contains `playedTricks`. Rolling back to such a build makes every game that completed a trick since the deploy unreadable. Accepted; mitigated by releasing the field before the seating change (FR-1752) and by noting it in `docs/deployment.md`. Rationale: deriving history from events at decision time would need the event log in the AI loop, a larger change than one optional field.

## 6. Non-functional requirements

- **NFR-1700 (decision time)** On the 10-core reference machine of spec 12, in the 6-player cells of a default `pnpm eval-plays` run (both presets), `plan-play-v1`'s `choose` calls have p95 ≤ 10 ms. Rationale: a move request plays at most `players − 1` AI decisions before a human acts, so about 50 ms of AI play in the worst case, within the 500 ms p95 move target (spec 08 BR-806).
- **NFR-1701 (simulation cost)** `pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1+plan-play-v1` takes at most 6× the time of the same command with `--strategy tree-bid-v1`.
- **NFR-1702 (dependencies)** `package.json` dependencies are unchanged.
- **NFR-1703 (evaluation time)** `pnpm eval-plays` at the defaults, a single process, completes in at most 4 h on the reference machine (about 2 h expected: roughly 2 × 4 × 1,000 games for the rollout composite at about 1,000 decisions per game, a few ms each).
- **NFR-1704 (quality)** FR-1751 and FR-1753 are the quality thresholds.

## 7. Data & Interfaces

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

### 7.4 `pnpm eval-plays` output

```
preset: argentina-fidepo  players: 5  games: 1000  baseline: tree-bid-v1+to-bid-v1
composite                    made-bid   pts/seat/game   made-bid diff (95% CI)   points diff (95% CI)    decision ms p50/p95
tree-bid-v1+to-bid-v1        xx.x %     xx.x            —                        —                       x.xx / x.xx
tree-bid-v1+plan-play-v1     xx.x %     xx.x            +x.x pp [+x.x, +x.x]     +x.x [+x.x, +x.x]       x.xx / x.xx
```

Values illustrative; labels and order fixed, one decimal.

## 8. Verification criteria

State and knowledge
- VC-1700: play a 3-player game of 3 cards to completion → after each trick `playedTricks.length` grows by one, equals the tricks played so far, and the last element equals `lastTrick`; at the next hand it is `[]`.
- VC-1701: a stored mid-hand state without `playedTricks`, then a trick completes → the field is still absent; `knowledge.playedTricks` is `null` for the next AI decision; the game still plays to `game-over`.
- VC-1702: `runAiLoop` over a game with one human and two AI seats → each AI decision's context has `knowledge` with all fields of §7.1; the human seat's context has none.
- VC-1703: `JSON.stringify(knowledge)` for 50 AI decisions → contains no card that is neither in `playedTricks` nor in an argument passed to its functions; a grep of `src/players` for imports of `engine`, `score`, `service` → none.
- VC-1704: `random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1` called with and without a fourth argument over 100 recorded decisions → identical moves; an AI player built with a stub strategy → the stub receives `ctx.knowledge` as its fourth argument.

Composition
- VC-1710: `getStrategy('tree-bid-v1+plan-play-v1').name` → `'tree-bid-v1+plan-play-v1'`; bidding decision → same move as `tree-bid-v1` for the same view; playing decision → same move as `plan-play-v1`.
- VC-1711: `getStrategy('nope+to-bid-v1')`, `'tree-bid-v1+nope'`, `'a+b+c'`, `'+to-bid-v1'`, `'tree-bid-v1+'` → each throws `UnknownStrategyError` containing the name.
- VC-1712: `PLAY_POLICY_NAMES` → `['to-bid-v1','plan-play-v1']`; `STRATEGY_NAMES` → as before this spec; `getStrategy('random')` is the same object; `pnpm generate-data run … --strategies tree-bid-v1+to-bid-v1` → rejected as an unknown strategy.
- VC-1713: 200 seeded `argentina-fidepo` games × 3,4,5,6 players, `tree-bid-v1` vs `tree-bid-v1+to-bid-v1` → identical move sequences; same for `baseline-v1-tobid`.
- VC-1714: a playing decision with one legal move for `plan-play-v1`, with an `rng` that throws on use → returns the move, no throw.

Tracker
- VC-1720: a 4-player hand, deciding seat holds `[AS, KH]`, `playedTricks` holds 4 cards, `currentTrick` holds 2, trump card `7C`, not in the dealer's hand → `unseen` has `52 − 2 − 4 − 2 − 1 = 43` cards, contains none of those, and `hidden`/`stock` satisfy FR-1722.
- VC-1721: seat 2 plays `3H` on a spade lead in `playedTricks` → `voids[2]` contains `S`; seat 3 follows suit → no void. With `mustTrumpWhenVoid`, trump clubs and seat 2 playing the non-trump `3H` on that spade lead → `noTrump` contains seat 2; with `mustTrumpWhenVoid` off → it does not; with `mustOvertrump` on and `whenCannotOvertrump: 'any-card'`, a trump already on the table and seat 2 playing a non-trump → it does not.
- VC-1722: trump card is the dealer's last card (`trumpCardInDealerHand`), deciding seat is not the dealer, trump card not played → `known[dealer]` is `[trumpCard]`, the card is not in `unseen`, and the dealer's `hidden` is its `cardCount − 1`; deciding seat is the dealer, or the trump card already in `played` → `known` is empty for every seat.
- VC-1723: 10,000 samples from 200 recorded mid-hand views → each hand has its `known` cards plus the right number of drawn cards, every unseen card is used exactly once (hands plus stock), no void or `noTrump` is violated, and `relaxed` is `true` for at most 0.1 % of samples; a constructed view whose voids make an exact deal impossible → `relaxed: true` with `hidden` counts intact.
- VC-1724: two `sample` calls with equal rng state → identical; different rng state → different in at least one of 100 trials.

`to-bid-v1`
- VC-1730: 3 players, no trump, led `KH`, `tricksWon 0 < bid 1`, hand `[QH, AH, 3S]`, following → plays `AH` (weakest card that beats the table); `tricksWon 1 = bid 1`, hand `[QH, JH, 3S]` → plays `QH` (strongest card that does not beat the table, `KH` on the table); hand `[3S, 2S]` (void in hearts, no trump) with the bid met → plays `3S` (strongest by `tier × 100 + rankIndex`); leading with the bid not met, hand `[AS, 2D]` → plays `AS`.
- VC-1731: 200 seeded `argentina-fidepo` games per player count with `baseline-v1-tobid` seats → at every play decision `to-bid-v1` on the same view and knowledge returns the same card; `spanish-40` hands over 200 seeded `spain-ludoteka` games → no throw, every move legal.

`plan-play-v1`
- VC-1740: a constructed position on a two-suit, 12-card test deck with 3 players and 2 cards each, where the consistent deals are enumerable, and `to-bid-v1` plays a card that misses the bid in every deal while another legal card makes it in every deal → `plan-play-v1` returns the second card; on 200 recorded decisions `scoreCandidates` gives each card's mean over the same `samples` for all candidates, and the move returned is the first top-scoring one.
- VC-1741: `K` for `(L=2, R=30)`, `(L=3, R=30)`, `(L=8, R=48)` and `(L=2, R=2)` → `clamp(floor(ROLLOUT_WORK/(L×R)), 8, 128)` each time; the source of `plan-play-v1` and the tracker contains no `Date`, `performance.now` or `Math.random`.
- VC-1742: same inputs twice → identical moves; an rng wrapper that records its caller shows every read happens inside `sample`.
- VC-1743: `knowledge.playedTricks === null` → `plan-play-v1` returns the `to-bid-v1` move for 200 recorded decisions.
- VC-1744: 200 seeded games per player count in both presets, all seats `tree-bid-v1+plan-play-v1` (`random+plan-play-v1` for `spain-ludoteka`) → every game ends in `game-over`, card conservation holds, every move legal.
- VC-1745: a stub `PlayKnowledge` whose `legalPlays` or `trickWinner` is replaced → `scoreCandidates` uses the stub (rollouts use only the injected functions); two views identical except for the contents of an opponent's hidden hand (same unseen set, same counts) → identical `plan-play-v1` moves (BR-1704).
- VC-1746: rollouts with a stub `to-bid-v1` that always plays the lowest card → the scores change, and with the real `to-bid-v1` they equal the scores of a hand-computed deal (BR-1705).

Evaluation, simulate and seating
- VC-1750: `pnpm eval-plays --players 5 --games 200 --seed-prefix t` → prints the blocks of §7.4 for both presets in the fixed order, exit 0; the interval of a hand-checked 3-game input equals mean ± 1.96·sd/√3; `--players 7`, `--games 0`, `--preset nope` → one stderr line, exit 1, nothing on stdout.
- VC-1751: `pnpm eval-plays` at the defaults on the committed code → for each of the 4 `argentina-fidepo` cells the points-difference lower bound > 0 and the made-bid point estimate ≥ 0 (gate met), `spain-ludoteka` cells printed; recorded in the PR.
- VC-1752: after VC-1751 passes, `GameService.createGame` for `argentina-fidepo` → AI seats `strategy` is `tree-bid-v1+plan-play-v1`; for `spain-ludoteka`, `gamerules` and `mexico-bazas` → `random`; a game stored with `tree-bid-v1` seats loads and plays; with the gate not met → seats stay `tree-bid-v1`.
- VC-1753: 5-player `argentina-fidepo` → `plan-play-v1` made-bid difference ≥ +1.5 pp (Should; if missed, recorded).
- VC-1754: `pnpm eval-plays --players 3 --games 100 --seed-prefix s` twice → identical output except the decision-time percentiles.
- VC-1755: `pnpm simulate --games 5 --strategy tree-bid-v1+plan-play-v1` → seats carry that strategy and the summary prints; without `--strategy` → seats unchanged; `--strategy nope` → one stderr line, exit 1, nothing on stdout.

Non-functional
- VC-1760: `pnpm eval-plays` at the defaults → reported `plan-play-v1` p95 ≤ 10 ms in the 6-player cells of both presets, and the run takes ≤ 4 h (NFR-1700, NFR-1703).
- VC-1761: `pnpm simulate --players 5 --games 1000 --strategy tree-bid-v1+plan-play-v1` vs `--strategy tree-bid-v1` → time ratio ≤ 6 (NFR-1701); `package.json` dependencies unchanged (NFR-1702).

Business rules
- VC-1770: the spec 04 simulation suite (`pnpm test:sim`) with `tree-bid-v1+plan-play-v1` and `random+plan-play-v1` seats added to every preset × player count → all invariants, determinism and replay checks pass (BR-1700, BR-1703).
- VC-1771: a stored game fixture from before this spec (no `playedTricks`) round-trips through load and save unchanged, and the HTTP response schemas of spec 08 still validate (BR-1706).
- VC-1772: a golden file of 50 recorded `plan-play-v1` decisions (view, knowledge, rng state → move) → the same moves after any later change to the module (BR-1701).
- VC-1773: a state containing `playedTricks` parses with the new `HandStateSchema`, and a state with an unknown extra key is still rejected; `docs/deployment.md` states the rollback limit (BR-1707).

## 9. Assumptions

- Opponents play roughly toward their public bids; rollouts under BR-1705 are an approximation. The evaluation (all seats one composite) measures the policy against copies of itself, not against humans; a gain there is evidence, not proof, of a stronger opponent for a human.
- The sampler is approximately uniform over consistent deals, not exactly; no result in this spec depends on exact uniformity.
- With `mustFollowSuit: true` in every preset, a failure to follow suit always reveals a void; no preset lets a seat decline to follow while holding the suit.
- `ROLLOUT_WORK` is chosen in the plan to meet NFR-1700 and FR-1751, then fixed (BR-1701).
- A single play decision is built from one `PlayKnowledge`; its construction cost is below the noise of NFR-1700.

## 10. Open Questions

None.
