# AI players

How the computer-controlled seats decide what to do in La Podrida. This is the overview; the full
training and evaluation story of the learned models is in [`docs/bid-model.md`](../../docs/bid-model.md).

## The shape of an AI player

A game has two decisions per hand, and every AI strategy answers both through one interface
(`AIStrategy` in `player.ts`):

- **Bid** — how many tricks to ask for (_basas a pedir_). The dealer may not pick the bid that makes
  all bids add up to the cards dealt.
- **Play** — which card to throw in each trick.

A strategy receives the `PlayerView` (its own hand, the trump card, the bids so far, the current
trick; never other hands) plus the list of **legal moves** the engine computed, and returns one of
those moves. It can therefore never cheat or make an illegal move. The strategy name is stored in
each seat of a game, so a game saved with an old strategy always replays with that same behaviour.
That is why released strategies are **never edited**: a better model is a new name.

Strategies are registered by name in `registry.ts`; `getStrategy(name)` resolves them.

## The strategies

| Name                     | Bids                                                                  | Plays                                           | Used for                                                        |
| ------------------------ | --------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------- |
| `random`                 | uniformly random legal move                                           | uniformly random legal move                     | Non-default presets; the weakest opponent and a sanity baseline |
| `baseline-v1`            | hand-written probability estimate, with a small random nudge          | mixes two rules per hand (`natural` / `to-bid`) | Generating training data                                        |
| `baseline-v1-tobid`      | same as `baseline-v1`                                                 | always `to-bid`                                 | Comparison point in evaluations                                 |
| `tree-bid-v1`            | single decision tree predicting tricks taken                          | `to-bid` rule                                   | First learned model (still registered)                          |
| `tree-bid-v1-explore`    | like `tree-bid-v1`, but in 40 % of bids shifts the target by ±1 or ±2 | `to-bid` rule                                   | Generating training data for v2                                 |
| `tree-bid-v2`            | boosted ensemble valuing every legal bid                              | `to-bid` rule                                   | Previous default (still registered)                             |
| `tree-bid-v2-explore`    | like `tree-bid-v2`, with 40 % exploration of the bid                  | `to-bid` rule                                   | Generating training data for v3                                 |
| **`tree-bid-v3`**        | same model family as v2, retrained on `plan-play-v1` data             | `to-bid` rule (plain name)                      | Bid half of the default AI                                      |
| `tree-bid-v3-explore`    | like `tree-bid-v3`, with 40 % exploration of the bid                  | `to-bid` rule                                   | Generating training data for v4 (never seated)                  |
| `tree-bid-v5`            | one boosted model per player count (3..6), v3 recipe                  | `to-bid` rule (plain name)                      | Registered; beats v3 at 3 and 4 players only (bid guide §10)    |
| **`tree-bid-v5-hybrid`** | `tree-bid-v5` models at 3 and 4 players, `tree-bid-v3` at 5 and 6     | `to-bid` rule (plain name)                      | Bid half of the default AI                                      |
| `tree-bid-v4`            | two boosted heads (expected tricks, chance of making the bid)         | `to-bid` rule (plain name)                      | Registered and evaluated, not seated (see the bid model guide)  |

New games in the default preset (`argentina-fidepo`) seat the composite **`tree-bid-v5-hybrid+plan-play-v3`**: `tree-bid-v5-hybrid` bids (per-count models at 3 and 4 players, `tree-bid-v3` at 5 and 6) and the `plan-play-v3` policy plays the cards by Monte-Carlo rollouts over the cards still unseen (see [`docs/card-play-model.md`](../../docs/card-play-model.md)). The other presets
(`spain-ludoteka`, `gamerules`, `mexico-bazas`) keep `random`, because the models were trained and
measured only on that preset and the 52-card French deck.

A name `<bid>+<play>` combines any bid strategy with a play policy:

| Play policy                       | How it picks a card                                                                                   | Seated                            |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------- |
| `to-bid-v1`                       | the play-to-the-bid rule                                                                              | no                                |
| `plan-play-v1`                    | rollouts with a small work budget, imagined seats play `to-bid-v1`                                    | no (seated before `plan-play-v3`) |
| `plan-play-v2`                    | rollouts with weighted imagined deals                                                                 | no                                |
| **`plan-play-v3`**                | rollouts with a much larger budget, imagined seats play `rollout-v2`; about 50 ms per decision at p95 | yes                               |
| `plan-play-v1-explore`            | `plan-play-v1` with 10 % random cards, for training data                                              | never                             |
| `split-play-v1`, `single-play-v1` | learned per-card value models, no search                                                              | no                                |

### `random`

Picks any legal move. It meets its bid in only about 15–22 % of hands, which makes it a useful floor.

### `baseline-v1` and `baseline-v1-tobid` (hand-written heuristics)

**Bidding.** Each card gets a probability of winning a trick; the sum over the hand is the estimate:

| Card                        | Probability                   |
| --------------------------- | ----------------------------- |
| Trump of rank `r`           | `0.1 + 0.9 × ((r − 2) / 12)²` |
| Off-suit ace / king / queen | 0.75 / 0.40 / 0.20            |
| Anything else               | 0                             |

The estimate is rounded, nudged by −1 / 0 / +1 (15 % / 70 % / 15 %) so it is not predictable, clamped
to the cards dealt, and the nearest legal bid is chosen.

**Playing.** Two rules, both deterministic:

- **Win rule** — leading: strongest card; following: the weakest card that beats the current winner,
  else the weakest card.
- **Lose rule** — leading: weakest card; following: the strongest card that does _not_ beat the
  winner, else the weakest card.

`baseline-v1-tobid` always plays **to its bid**: win rule while it has fewer tricks than it bid, lose
rule once it has as many. `baseline-v1` flips a reproducible coin per seat and hand: half the time it
plays `natural` (always the win rule), half the time `to-bid`. That mix is deliberate: it makes the
tricks a seat takes depend on the others' bids, which is what a learned model needs to see in the data.

### `tree-bid-v1` (decision tree)

A single regression tree trained on ~1 M simulated games of `baseline-v1`. For a bid it:

1. Computes **29 features** from what the seat can see: hand shape, trump count and rank, aces/kings/
   queens off-suit, voids and singletons, position relative to the dealer, tricks already claimed by
   earlier bids, forbidden bid, and the heuristic estimate.
2. Walks the tree to a **predicted number of tricks taken** (a decimal).
3. Adds a small per-hand-size calibration offset, clamps to `[0, cards dealt]`.
4. Chooses the nearest legal bid (ties go higher).

Cards are played with the `to-bid` rule; play is not learned. Result vs `baseline-v1-tobid`: made-bid
rate up by +8 to +12 percentage points depending on the number of players.

Its weakness: it learned from `natural` play (win every trick) but plays to its bid, so it slightly
over-predicts.

### `tree-bid-v2` (boosted bid-value model, a previous default)

v2 fixes that mismatch and changes the question being asked:

- **It values bids instead of predicting tricks.** For each legal bid it predicts the **points** the
  seat will score (`10 + tricks` if the bid is met, `tricks` if not) and asks for the best one.
- **It learns from how the AI really plays.** Training data comes only from `to-bid` hands, so the
  effect of the bid on the tricks taken is in the data.
- **Exploration.** The data was generated by `tree-bid-v1-explore`, which deliberately bids away from
  its best guess 40 % of the time; otherwise the model would never see the consequences of those bids.
- **More features.** The 29 v1 features plus 9 hand/table features and 5 that depend on the candidate
  bid itself.
- **A boosted ensemble.** 400 trees of at most 31 leaves (`HistGradientBoostingRegressor`), exported
  to JSON and run in plain TypeScript with no ML runtime.

Result vs v1 (same deals, 2,000 games per player count): made-bid rate +2 to +7 pp and
+5 to +20 points per seat per game, strongest with 3 players. A bid takes well under a millisecond.

Cards are played with the `to-bid` rule unless a composite names another play policy. v2 learned only from `to-bid` hands, so it was not retrained for `plan-play-v1` until `tree-bid-v3`.

## Where things live

| What                                  | Where                                                                                                                             |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Strategy interface, AI player wrapper | `player.ts`, `ai-player.ts`                                                                                                       |
| Strategy registry                     | `registry.ts`                                                                                                                     |
| Strategies                            | `strategies/` (`random`, `baseline`, `tree-bid`, `explore-bid`, `q-bid`, `q4-bid`, `explore-q-bid`)                               |
| Play policies, card tracker           | `policies/` (`to-bid`, `plan-play`, `plan-play-v2`, `plan-play-v3`, `rollout-v2`, `plan-play-explore`, `split-play`), `tracking/` |
| Feature definitions (TypeScript)      | `features/bid-features.ts`, `features/bid-features-v2.ts`                                                                         |
| Model loaders and the shipped models  | `models/` (`bid-tree-v1`, `bid-q-v2` to `bid-q-v4`, `bid-q-v5-{3,4,5,6}p`, `play-{trump,notrump,single}-v1`)                      |
| Training code (Python, offline only)  | `ml/bid-model/`                                                                                                                   |

The feature code exists twice, in TypeScript (play time) and Python (training), and shared fixtures in
`tests/fixtures/` are checked by both so they cannot drift apart.

## Commands

```sh
pnpm eval-bids --players 5 --games 200        # random vs baseline-v1-tobid vs tree-bid-v1
pnpm eval-bids-q --model src/players/models/bid-q-v2.json --games 2000   # v2 vs v1
pnpm generate-data run ...                    # simulate games and record decisions (training data)
pnpm simulate                                 # all-AI games with `random`
pnpm eval-plays --players 3 --games 20        # card-play policies, paired (see the card-play guide)
```

## Adding a new model version

Never edit a released model. Train and export a candidate, evaluate it head-to-head against the
current one before committing, copy it to `models/` under a new name, register it in `registry.ts`,
and only then point new games at it in `src/service/game-service.ts`. The detailed procedure is in
[`docs/bid-model.md`](../../docs/bid-model.md) §4.4.
