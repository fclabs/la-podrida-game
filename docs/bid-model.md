# La Podrida — The Bid Model

> Status: shipped · Scope: how the AI decides how many tricks to ask for (_basas a pedir_), how the model behind it is built, evaluated and replaced. The project-wide guide is [`development.md`](./development.md); §22 there is the short command reference for this pipeline.

## 1. What the AI does

The first AI strategy, `random`, picks a uniformly random legal move, bids included. It makes its bid in about 15 % of the hands. The first learned opponent is **`tree-bid-v1`**, a strategy that decides its bid with a small decision tree and plays its cards with a hand-written rule; §1.1 to §3 describe it, and the later models that the default game seats are in §8 and §10.

New games in the `argentina-fidepo` preset (the default) seat their AI players with `tree-bid-v5-hybrid+plan-play-v3` (§10; 3 and 4 players use per-count models, 5 and 6 use v3, so v3 is still the bid there): the v3 bid-value model (§8, an offspring of this tree and of the v2 model of §7) and its per-count successors, with the card-play policy of [`card-play-model.md`](./card-play-model.md). A later bid model, `tree-bid-v4` (§9), is registered but not seated because it did not beat `tree-bid-v3` in the paired evaluation. The other presets (`spain-ludoteka`, `gamerules`, `mexico-bazas`) keep `random`, because the model was trained and measured only on that preset's hand plan and on the 52-card French deck. A game that is already stored keeps the strategy names in its seats, so old games with `random` still load and play. `pnpm simulate` plays `random` on every seat unless you pass `--strategy`.

### 1.1 How a bid is chosen

When it is a seat's turn to bid, `tree-bid-v1` does four things, with no randomness:

1. **Describe the situation as 29 numbers** (the features, §1.2).
2. **Walk the tree.** The tree is a regression tree: from the root, each node compares one feature with a threshold and goes left or right until a leaf. The leaf holds the model's estimate of **how many tricks this seat will take** (a decimal such as 2.37).
3. **Correct and clamp.** A per-hand-size offset (the _calibration_, a number between −0.5 and +0.5 learned in training) is added, and the result is clamped between 0 and the number of cards dealt.
4. **Pick the nearest legal bid.** The strategy asks for the legal bid closest to that number. Two legal bids at the same distance resolve to the higher one. The dealer's forbidden bid is never a candidate, because the choice is made among the bids the engine lists as legal.

The tree is trained to predict tricks _taken_, not the bid to place. The bid is the prediction rounded to a legal value. Because the AI then plays to make its bid, it can usually do slightly better than the tree predicts.

### 1.2 What the features say

Every feature is something the seat can see when it bids: its own hand, the trump card, where it sits relative to the dealer, and the bids already made. Nothing hidden (other hands, the stock) and nothing about the outcome is used.

| Group | Features |
|---|---|
| Table | `n_players`, `cards_dealt`, `pos` (how many seats bid before this one; 0 is the first bidder, `n − 1` the dealer), `is_dealer`, `bidders_left`, `has_trump`, `fair_share` (`cards_dealt / n_players`) |
| Bids of the others | `sum_bids_before`, `tricks_unclaimed` (`cards_dealt` minus that sum), `unclaimed_per_bidder` (unclaimed tricks divided by the seats still to bid, this one included), `max_bid_before`, `mean_bid_before`, `n_zero_bids_before`, `forbidden_bid` (for the dealer, the bid that would make bids add up to the cards dealt; −1 for everyone else) |
| Trumps | `n_trumps`, `top_trump_rank`, `n_trumps_high` (trumps of rank J or higher) |
| Off-suit strength | `n_aces_off`, `n_kings_off`, `n_queens_off`, `n_kings_alone` (a king with no other card of its suit), `n_top_in_suit` (suits in which the hand holds the ace) |
| Shape | `n_voids`, `n_singletons`, `n_doubletons`, `longest_suit`, `longest_off_suit` |
| Summary scores | `hcp` (A 4, K 3, Q 2, J 1 over the whole hand), `est_baseline` (the hand-estimate of the heuristic strategy, §2.1) |

The bids of the seats before this one enter through the "bids of the others" group: a seat late in the order knows how many tricks are already claimed, and a seat that holds a strong hand when nobody else has asked for much should ask for more. How many tricks are left to claim given the hand size enters through `cards_dealt`, `tricks_unclaimed` and `unclaimed_per_bidder`. With no trump card (the largest hands of the default preset have none) every suit counts as off-suit and the trump features are 0. A **no-trump hand is a normal input**, not an error.

The exact definitions live in code, in two places that must agree: `src/players/features/bid-features.ts` (TypeScript, used at play time) and `ml/bid-model/src/bid_model/features.py` (Python, used for training). A shared fixture (`tests/fixtures/bid-features.json`, 200 real situations with their expected 29 numbers) is checked by both languages, so the two implementations cannot drift apart. The features carry a version number, `FEATURES_VERSION` (currently `1`), stored in the model file; a model trained on other definitions is refused when loaded.

### 1.3 How the cards are played

`tree-bid-v1` plays its cards as the heuristic strategy does when it plays "to its bid" (§2.1): it tries to win tricks while it has taken fewer than it bid, and to lose them once it has taken as many. Card play is not learned.

Seats in new `argentina-fidepo` games no longer bid or play this way: the composite seated today is `tree-bid-v5-hybrid+plan-play-v3` (§10), whose card play counts the cards played and plans by simulation. The plain `tree-bid-v1` strategy keeps the play rule above and is what stored games with that name use. See [`card-play-model.md`](./card-play-model.md).

## 2. Where the model came from

### 2.1 The heuristic strategies

The training data needs a player that bids and plays sensibly, so there are two hand-written strategies, `baseline-v1` and `baseline-v1-tobid`. They support only the 52-card French deck: a hand holding any other card (for example the Spanish `RO`) makes them throw `UnsupportedDeckError`, and so does `tree-bid-v1`.

**Bidding.** The strategy gives each card a probability of winning a trick and sums them over the hand to get `est`:

| Card | Probability |
|---|---|
| Trump of rank `r` (2…10 count as 2…10, J 11, Q 12, K 13, A 14) | `0.1 + 0.9 × ((r − 2) / 12)²` |
| Off-suit ace | 0.75 |
| Off-suit king | 0.40 |
| Off-suit queen | 0.20 |
| Any other card | 0 |

It rounds `est` half up and adds a small random nudge so it is not perfectly predictable: with probability 70 % nothing, 15 % minus one, 15 % plus one (one random number per bid). It clamps to the cards dealt and asks for the nearest legal bid (ties to the lower bid). `est` is also one of the 29 features.

**Playing.** The **win rule**: leading, play the strongest legal card; following, play the weakest card that beats the current winner, or the weakest card if none does. The **lose rule**: leading, play the weakest card; following, play the strongest card that does not beat the winner, or the weakest if every card wins. Strength is trump over led suit over other suits, then rank; ties go to the first legal move; card play draws no random numbers.

`baseline-v1` mixes two behaviours on purpose, chosen per seat and hand by a pure function of the game id, hand index and seat (a hash, so reproducible): about half the time it plays **`natural`** (always the win rule, trying to win every trick), the other half **`to-bid`** (win rule while it has taken fewer tricks than it bid, lose rule afterwards). `baseline-v1-tobid` has the same bids and always plays `to-bid`; it is the comparison point of the evaluation, since `tree-bid-v1` plays exactly like it and only the bid differs.

The mix is what makes learning possible. If every seat tried to win every trick, other players' bids would not change how many tricks a seat takes, and the bid-context features would carry no signal. The model is trained on the `natural` hands only: there, the tricks a seat takes show what its hand and the table could win, whereas in a `to-bid` hand the seat's own bid steers its tricks, and training on those would teach the tree its own past bids.

### 2.2 The dataset

A dataset is made with `pnpm generate-data` (see `development.md` §19), with the new `--record bids` mode (the generator also has `--record plays`, which writes only card plays for the card-play model, [`card-play-model.md`](./card-play-model.md) §9.2) that writes only bid rows (105, 108, 105 and 102 per game for 3, 4, 5 and 6 players), each with how many tricks the seat took in that hand, and a `play_mode` column telling `natural` from `to-bid`. The shipped model learned from 1,000,000 games, 250,000 for each of 3, 4, 5 and 6 players, every seat playing `baseline-v1` in `argentina-fidepo`:

| Run | Games | Bid rows | Size |
|---|---|---|---|
| `bid-3p` | 250,000 | 26,250,000 | 1.11 GB |
| `bid-4p` | 250,000 | 27,000,000 | 1.05 GB |
| `bid-5p` | 250,000 | 26,250,000 | 0.95 GB |
| `bid-6p` | 250,000 | 25,500,000 | 0.87 GB |
| Total | 1,000,000 | 105,000,000 | 3.98 GB |

Generation took about 2.25 hours on a 10-core laptop that was also doing other work. The data is git-ignored and lives in `.data/datasets/`; it is never committed.

### 2.3 Extracting, training and exporting

The Python project `ml/bid-model/` has three commands:

- **`extract`** reads generator runs, checks every shard's SHA-256 against its manifest first (it writes nothing if one is wrong), computes the 29 features for every bid row and writes Parquet files: `natural/` (the training rows, sampled uniformly down to 10,000,000 by default) and `bidplay/` (the `to-bid` rows, kept for analysis). It never reads the oracle `hidden_*` columns. It took 18.6 minutes and 13.9 GB of memory on the full dataset.
- **`train`** splits games, never rows, into train (80 %), validation (10 %) and test (10 %) by a hash of the game id, so the rows of one game never straddle two sets. It fits a scikit-learn `DecisionTreeRegressor` over a grid of leaf counts (256 to 4,096) and minimum leaf sizes (50, 200, 1,000), keeps the cell with the lowest validation error among those whose exported file is at most 600,000 bytes, learns the calibration offsets, and reports test error against two simple predictors. It took 9.6 minutes and 12.1 GB for the shipped model. It is single-threaded.
- **`export`** writes the model as one JSON file and a fixture of 200 feature rows with scikit-learn's predictions, then reloads the file and checks that a plain-Python walk of the tree reproduces those predictions. A mismatch deletes both outputs.

A model passes only if its test mean squared error is at most 90 % of the better of two baselines: the rounded `est_baseline` feature, and the average tricks for the same player count and hand size. If it does not, `train` exits 1, writes `train-failed.txt` and no `model.json`.

A fixed seed gives the same split, the same grid choice and a byte-identical model: the shipped one was trained twice and the two files compared equal.

## 3. Results

### 3.1 Prediction quality (test split, 1,000,535 rows)

| Predictor | Mean squared error | Mean absolute error |
|---|---|---|
| `tree-bid-v1` model | 1.0249 | 0.7235 |
| Rounded `est_baseline` | 3.2867 | 1.1124 |
| Average tricks by player count and hand size | 1.8024 | 1.0112 |

The tree error is 0.569 of the best baseline. It beats both at every hand size, from 1 card to 17. The chosen tree has 4,096 leaves and a file of 286,904 bytes. Validation error was still falling at the largest leaf count of the grid, so a bigger grid is a way to improve the next version.

### 3.2 Playing strength

`pnpm eval-bids` plays the same seeded games three times with all seats `random`, all `baseline-v1-tobid`, and all `tree-bid-v1`, in `argentina-fidepo`. The full run is 5,000 games per player count (about 48 minutes, single-threaded):

| Players | `random` made-bid | `baseline-v1-tobid` made-bid | `tree-bid-v1` made-bid | Gain over `baseline-v1-tobid` (95 % interval) |
|---|---|---|---|---|
| 3 | 14.2 % | 31.4 % | 42.5 % | +11.1 pp [+10.9, +11.2] |
| 4 | 16.6 % | 46.5 % | 54.7 % | +8.2 pp [+8.0, +8.3] |
| 5 | 19.5 % | 54.2 % | 63.4 % | +9.1 pp [+9.0, +9.3] |
| 6 | 22.1 % | 58.3 % | 70.0 % | +11.6 pp [+11.5, +11.8] |

"Made-bid" is the share of bids that were met exactly. Average points per seat per game are 256.5 (3 players), 196.3 (4), 157.1 (5) and 132.3 (6) for `tree-bid-v1`, against 217.7, 174.2, 137.9 and 112.5 for `baseline-v1-tobid`. The difference is computed game by game on the same deals, which is why the intervals are narrow.

### 3.3 Cost

A bid takes 0.00177 ms on average (100,000 recorded five-player views, one Node process). Playing 1,000 five-player games took 37.3 s with `tree-bid-v1` against 36.6 s with `random`, 1.019 times as long. The 286 KB model is bundled into the app through the strategy registry.

## 4. Tasks

All commands run from the repository root unless a `cd` is shown. You need `pnpm install` for Node, and [`uv`](https://docs.astral.sh/uv/) for Python (it installs the pinned Python 3.14 itself). Nothing in the app runs Python: the only bridge between the two worlds is the model JSON file.

### 4.1 Check the current model

```sh
pnpm eval-bids --players 5 --games 200 --seed-prefix docs
```

prints:

```
eval-bids: players 5  games 200  seed-prefix docs
random:             made-bid 19.4%  points/seat/game 64.7
baseline-v1-tobid:  made-bid 53.6%  points/seat/game 136.5
tree-bid-v1:        made-bid 63.6%  points/seat/game 157.5
tree-bid-v1 − baseline-v1-tobid: made-bid +10.0 pp  95% CI [+9.3, +10.8]
```

Options: `--players 3..6` (default: all four in turn), `--games` (default 5,000), `--seed-prefix` (default `eval-bids`; game `i` uses seed `<prefix>-<i>`; the same prefix always prints the same output) and `--model <path>` (default: the committed model). `--players 7` or a missing `--model` file prints one `eval-bids: …` line to stderr and exits 1. Nothing is printed until all games are played; the default run takes about 48 minutes. Use `--games 20` for a quick look (a few seconds), but expect a wide interval.

### 4.2 Generate a dataset

One run per player count. For a small trial:

```sh
pnpm generate-data run --run-id toy --preset argentina-fidepo --players 5 --games 400 \
  --shard-size 200 --record bids \
  --strategies baseline-v1,baseline-v1,baseline-v1,baseline-v1,baseline-v1
pnpm generate-data validate --run-id toy
```

`--strategies` needs one name per seat. The trial takes about 10 seconds and `validate` prints `status: OK` and `record: bids`. The real runs use `--run-id bid-3p … bid-6p`, `--players 3 … 6`, `--games 250000`, `--shard-size 1000` and `--replay-every 100` (the default; one game in a hundred is replayed and compared), one after another. All four together take about 2 hours on 10 cores. Output goes to `.data/datasets/<run-id>/`.

A run can be killed at any time and finished by running the same command again. The run id is part of every game's seed: the same id with the same parameters reproduces identical shards, a different id plays different games.

### 4.3 Extract, train, export

```sh
cd ml/bid-model
uv sync
uv run bid-model extract --run-id bid-3p --run-id bid-4p --run-id bid-5p --run-id bid-6p \
  --out ../../.data/features/v2
uv run bid-model train --features ../../.data/features/v2 --out ../../.data/models/v2 --seed 1 \
  --run-id bid-3p --run-id bid-4p --run-id bid-5p --run-id bid-6p
uv run bid-model export --model ../../.data/models/v2 --out ../../.data/models/v2/bid-tree-v2.json \
  --fixture ../../.data/models/v2/bid-tree-predictions.json
```

`--datasets` (default `.data/datasets` at the repository root, whatever the current directory) says where the runs are; `--max-rows` and `--seed` of `extract` control the sampling; `--run-id` of `train` is recorded in the model so it says what it was trained on. Allow about 20 minutes for `extract`, 10 for `train`, and 14 GB of memory.

The same three commands at toy scale, with `--smoke` (a tiny grid, no pass/fail threshold and no minimum sample size), take seconds. This is what the automated end-to-end test does:

```sh
T=$(mktemp -d)
pnpm generate-data run --run-id toy --preset argentina-fidepo --players 5 --games 400 \
  --shard-size 200 --record bids --out $T/datasets \
  --strategies baseline-v1,baseline-v1,baseline-v1,baseline-v1,baseline-v1
cd ml/bid-model
uv run bid-model extract --run-id toy --datasets $T/datasets --out $T/features
uv run bid-model train --features $T/features --out $T/model --run-id toy --smoke
uv run bid-model export --model $T/model --out $T/bid-tree-toy.json --fixture $T/fixture.json --smoke
cd ../..
pnpm eval-bids --players 5 --games 20 --model $T/bid-tree-toy.json
```

Every failure of `bid-model` prints one `bid-model: <problem>` line to stderr and exits 1.

### 4.4 Ship a new model version

A released model is never edited: stored games and datasets name the strategy that played them, so a strategy's behaviour must not change under its name. A new model is a new file and a new strategy name, `bid-tree-v2`.

1. Train and export a candidate as in §4.3 (a new `--out` folder, a new `v2` name).
2. Evaluate it _before_ committing: `pnpm eval-bids --model .data/models/v2/bid-tree-v2.json` at the default 5,000 games, run in the background, with no other heavy work on the machine. Every player count must show a gain over `baseline-v1-tobid` with an interval above 0, and `train` must have passed its own threshold. If not, do not ship it. Nothing in the app checks the model's `metrics` at run time; this is a release procedure.
3. Copy the model to `src/players/models/bid-tree-v2.json` and its fixture to `tests/fixtures/`. Do not reformat the JSON by hand; both paths are in `.prettierignore`.
4. Register `tree-bid-v2` in `src/players/registry.ts` with `createTreeBidStrategy(parseBidTreeModel(<the JSON>))` (the factory currently hardcodes the name `tree-bid-v1`, so first give it a name parameter), and update the `STRATEGY_NAMES` assertion in `tests/unit/players/registry.test.ts`, add the new pair to `MODEL_FIXTURE_PAIRS` in `tests/unit/players/bid-tree-model.test.ts`, and, if the new games should use it, change the seat strategy in `src/service/game-service.ts` and its test in `tests/unit/service/seat-strategy.test.ts`.
5. Run the full gate (`development.md` §22.6).

If the features change (a different number or meaning), bump `FEATURES_VERSION` in both languages, regenerate the shared fixture with `pnpm tsx scripts/make-bid-fixtures.ts`, and train a new model; the loader refuses a model whose feature version or names do not match the code.

### 4.5 Where things live

| What | Where | Committed |
|---|---|---|
| Datasets | `.data/datasets/<run-id>/` | no |
| Extracted features | the `--out` of `extract`, e.g. `.data/features/v1/` | no |
| Training outputs (`model.json`, `metrics.json`, `test-sample.parquet`) | the `--out` of `train`, e.g. `.data/models/v1/` | no |
| The shipped model | `src/players/models/bid-tree-v1.json` | yes |
| Its prediction fixture | `tests/fixtures/bid-tree-predictions.json` | yes |
| Smoke model and fixture used by tests | `tests/fixtures/smoke/` | yes |
| Features fixture shared by both languages | `tests/fixtures/bid-features.json` | yes |
| Python project, with `uv.lock` | `ml/bid-model/` | yes (not `.venv`) |

The model file holds the tree (arrays indexed by node, as in scikit-learn: for a leaf, the feature index is −2 and both children −1), the calibration offsets, the list of feature names, `trained_on` (run ids, row count, seed, scikit-learn and NumPy versions) and the test `metrics`.

## 5. Limits

- **Trained on `natural` play.** The data shows the tricks a seat takes when it tries to win every trick. The AI plays to its bid, so the model slightly over-predicts. The calibration offsets only correct rounding and regression to the mean _inside_ the `natural` data; they cannot correct this shift. The head-to-head evaluation (§3.2) is the only real check on it.
- **One preset, one deck.** Trained and measured only on `argentina-fidepo` with the French 52-card deck. Other presets keep `random`; a Spanish-deck card throws `UnsupportedDeckError`.
- **Card play is not learned.** Only the bid is learned (a learned card-play policy, `split-play-v1`, was built and not seated; see [`card-play-model.md`](./card-play-model.md) §9). The plain `tree-bid-v1` play rule does not count cards or remember who is void; composites with a rollout policy such as `tree-bid-v5-hybrid+plan-play-v3` do (see [`card-play-model.md`](./card-play-model.md)).
- **One tree.** No exploration, no retraining on the model's own games, no boosted trees or neural networks. Those are later steps. About 80 % of the generated `natural` rows were not used by the first training.
- **The three-player dataset is below the intended band.** 29.8 % of 3-player bids were made by `baseline-v1`, just under the 30 % target; it is stable across runs and did not stop the work.
- **Numbers depend on the machine.** All timings come from one 10-core laptop, partly loaded by other work.

## 6. Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `uv: command not found` | Install `uv`. The Python tests and the end-to-end test need it; CI for the app does not (the end-to-end test is skipped unless `BID_MODEL_E2E=1`). |
| `uv sync` wants another Python | The project needs Python 3.14 (`>=3.14,<3.15`, scikit-learn `~=1.7.0`). `uv` downloads it by itself; if it cannot, install 3.14 and point `uv` at it. |
| `bid-model: …` and exit 1 | Read the line: a missing run, a manifest of another schema version, a shard whose SHA-256 does not match, or a model that failed its checks. `extract` writes nothing when a hash fails. |
| `generate-data: run "<id>" was written by schema <s>/generator <g>; this build needs 2/4` | The run is from an older generator, so it plays other rules. Nothing migrates it: regenerate under a new id. |
| `generate-data: run "<id>" has a different record` | You are resuming a run with another `--record` than it was started with. Use the original flag or a new run id. |
| A run was killed | Run the same command again; completed shards are skipped. Use one run id for the whole run: a different id plays different games. |
| `train` exits 1 and writes `train-failed.txt` | The tree did not beat the best baseline by the required margin. Do not use that output; see §4.4 for what to try next. |
| `UnsupportedDeckError: … RO` | A seat holds a card that is not in the French 52-card deck, with `baseline-v1`, `baseline-v1-tobid` or `tree-bid-v1`. These strategies are only seated for `argentina-fidepo`. |
| `bid-tree-model: …` thrown when the app starts | The model JSON is malformed or built for other features. The loader checks the feature version and names, array lengths and that children come after their parent. |
| `eval-bids: model not found: <path>` | The path given with `--model` (or the committed default) does not exist. |
| Memory errors in `extract`/`train` | They need about 14 GB with the default 10,000,000 rows. Lower `--max-rows`. |

## 7. The v2 bid-value model (`tree-bid-v2`)

`tree-bid-v2` was the bid model of `argentina-fidepo` before the card-play work; the seated bid is now `tree-bid-v5-hybrid` (§10), built on `tree-bid-v3` (§8), which reuses v2's feature set. `tree-bid-v1` and `tree-bid-v2` stay registered and unchanged, because stored games name the strategy that played them.

### 7.1 What changed

- **It values bids instead of predicting tricks.** v1 predicts the tricks a seat will take and rounds. v2 predicts the _points_ the seat will score in the hand (`10 + tricks` if the bid is met, `tricks` if not) for each legal bid, and asks for the bid with the highest prediction. The dealer's forbidden bid is never a candidate.
- **It learns from the way the AI really plays.** v1 learned from `natural` play (win every trick) but plays to its bid. v2 learns only from `to-bid` hands, so the effect of the bid on the tricks is in the data.
- **Exploration.** The data comes from `tree-bid-v1-explore`, a data-generation strategy that bids like v1 but in 40 % of bids moves the target by −2, −1, +1 or +2. Without that, the model would never see what happens when a seat bids away from its best guess.
- **More features.** The 29 v1 features plus 9 (`trump_card_rank`, `second_trump_rank`, `outstanding_higher_trumps`, `second_longest_suit`, `mean_rank`, `est_minus_unclaimed`, `est_minus_fair`, `bids_vs_fair`, `n_ten_plus`), and 5 that depend on the candidate bid (`bid`, `bid_minus_est`, `bid_minus_unclaimed_pb`, `bid_minus_fair`, `bid_ratio`). Defined in `src/players/features/bid-features-v2.ts` and `ml/bid-model/src/bid_model/features_v2.py`; both agree to 1e-9 on `tests/fixtures/bid-q-predictions.json`.
- **A boosted ensemble.** 400 trees of at most 31 leaves (scikit-learn `HistGradientBoostingRegressor`, learning rate 0.08, minimum 200 rows per leaf), exported as JSON (`src/players/models/bid-q-v2.json`, 887 KB). Bundled in the app.

### 7.2 Training session

200,000 games (50,000 for each of 3, 4, 5 and 6 players, every seat `tree-bid-v1-explore`), 21 M bid rows, 8.4 M kept by `q-extract`; split by game id like v1.

```sh
for n in 3 4 5 6; do   # S = n copies of tree-bid-v1-explore, comma separated
  pnpm generate-data run --run-id q-${n}p --players $n --games 50000 --shard-size 5000 \
    --record bids --strategies $S
done
cd ml/bid-model
uv run bid-model q-extract --run-id q-3p --run-id q-4p --run-id q-5p --run-id q-6p \
  --out ../../.data/features/q1
uv run bid-model q-train --features ../../.data/features/q1 --out ../../.data/models/q1 \
  --run-id q-3p --run-id q-4p --run-id q-5p --run-id q-6p
uv run bid-model q-export --model ../../.data/models/q1/q-model.json \
  --out ../../src/players/models/bid-q-v2.json --fixture ../../tests/fixtures/bid-q-predictions.json
```

Generation took 26 minutes, extraction 1.5 minutes. Test MSE of the predicted points is 17.20, against 21.61 for the mean points per (hand size, bid).

### 7.3 Playing strength

`pnpm eval-bids-q --model src/players/models/bid-q-v2.json --games 2000` (the mixed table alternates v2 and v1 seats, flipping each game; same seeded deals):

| Players | v1 made-bid | v2 made-bid | v2 − v1 points/seat/game (95 % interval) |
|---|---|---|---|
| 3 | 42.5 % | 49.5 % | +20.4 [+18.8, +22.0] |
| 4 | 54.7 % | 59.1 % | +15.1 [+14.0, +16.1] |
| 5 | 63.5 % | 65.9 % | +8.0 [+7.2, +8.9] |
| 6 | 69.9 % | 71.4 % | +5.0 [+4.4, +5.6] |

### 7.4 Next steps

Retrain on data generated by v2 itself with exploration (another round), tune the grid (more trees, more leaves), and learn the card play.

## 8. The v3 bid-value model (`tree-bid-v3`)

`tree-bid-v3` is part of the default bid of `argentina-fidepo`: `tree-bid-v5-hybrid` (§10) uses it at 5 and 6 players. It is the same boosted Q model and feature set as `tree-bid-v2` (`src/players/models/bid-q-v3.json`, fixture `tests/fixtures/bid-q-v3-predictions.json`), retrained on data in which every seat plays cards with `plan-play-v1`. `tree-bid-v1` and `tree-bid-v2` stay registered and unchanged, and stored games keep their strategy names.

### 8.1 Why

`tree-bid-v2` learned the value of a bid from games played with the baseline card play. With `plan-play-v1` the same bid earns different points, and `tree-bid-v2+plan-play-v1` failed the card-play gate (FR-1751: worse with 3 players, flat with 4; `specs/17-card-play-model-plan-artifacts/evaluation/eval-plays-argentina-tree-bid-v2.txt`). **A Q model learns from the play style in its data, so retrain it when the card-play policy changes.**

### 8.2 Recipe and regeneration

250,000 games (62,500 for each of 3, 4, 5 and 6 players, `argentina-fidepo`), every seat `tree-bid-v2-explore+plan-play-v1`: v2's Q exploration recipe with the plan-play card play, recorded with `--record bids`. 9.2 M rows kept; test MSE 16.84 against 20.78 for the cell-mean baseline.

```sh
for n in 3 4 5 6; do   # S = n copies of tree-bid-v2-explore+plan-play-v1, comma separated
  pnpm generate-data run --run-id q3-${n}p --players $n --games 62500 --shard-size 5000 \
    --record bids --strategies $S
done
cd ml/bid-model
uv run bid-model q-extract --run-id q3-3p --run-id q3-4p --run-id q3-5p --run-id q3-6p \
  --out ../../.data/features/q3
uv run bid-model q-train --features ../../.data/features/q3 --out ../../.data/models/q3 \
  --run-id q3-3p --run-id q3-4p --run-id q3-5p --run-id q3-6p
uv run bid-model q-export --model ../../.data/models/q3/q-model.json \
  --out ../../src/players/models/bid-q-v3.json --fixture ../../tests/fixtures/bid-q-v3-predictions.json
```

The data generator accepts composite names in `--strategies` here because the composite seat strategies were added for this retraining (`tree-bid-v2-explore+plan-play-v1`); the run is slow because every card is chosen by rollouts.

### 8.3 Registration

Add `bid-q-v3.json` and register `createQBidStrategy(parseBidQModel(<the JSON>), 'tree-bid-v3')` in `src/players/registry.ts`; add the pair to the model fixture tests and the new names to the `STRATEGY_NAMES` assertion in `tests/unit/players/registry.test.ts`; seat it in `GameService.createGame`, at the time as `tree-bid-v3+plan-play-v1`, and update `tests/unit/service/seat-strategy.test.ts`.

### 8.4 Gate result

`pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3`, 1,000 paired games per player count (`specs/17-card-play-model-plan-artifacts/evaluation/eval-plays-argentina-tree-bid-v3.txt`): made-bid difference +5.6 / +5.0 / +3.7 / +2.4 pp and points difference +19.6 / +13.5 / +7.8 / +4.1 (lower CI bounds +18.4 / +12.6 / +7.2 / +3.7) at 3 / 4 / 5 / 6 players; 6-player decision time p50 / p95 0.47 / 1.14 ms. The gate is met. Details in [`card-play-model.md`](./card-play-model.md) §4.4.

## 9. The v4 bid-value model (`tree-bid-v4`): built, evaluated, not seated

`tree-bid-v4` is a two-head successor to `tree-bid-v3`, trained on a second round of self-play data. It was built completely (data, training, export, registration, paired evaluation) and **it did not pass the evaluation that decides seating**: against `tree-bid-v3` with the same card play, no player count showed a points improvement distinguishable from zero. `argentina-fidepo` therefore kept `tree-bid-v3` (at the time seated as `tree-bid-v3+plan-play-v1`). `tree-bid-v4` stays registered (as the plain name and as `tree-bid-v4+plan-play-v1`) so that it can be evaluated again or used as a starting point, and its files, tests and pipeline commands are kept. This section records what was tried and why, how to reproduce it, and what was measured.

### 9.1 Intent: what was meant to improve

`tree-bid-v3` regresses _points_ directly: one model predicts `10 + tricks` or `tricks` for every legal bid. That target mixes two different things, how many tricks the seat will take and whether that number equals the bid. The second is a yes/no event that a classification loss fits more naturally. `tree-bid-v4` splits the prediction:

- **Head T** (`HistGradientBoostingRegressor`, squared error) predicts the tricks the seat will take, given the hand, the table and a candidate bid.
- **Head M** (`HistGradientBoostingClassifier`, log loss) predicts the probability that the tricks equal the candidate bid ("made").
- **The score of a bid** is `score = T + 10 × M`, with `M` clamped to 0..1, and the strategy asks for the legal bid with the highest score (ties go to the lower bid; the dealer's forbidden bid is never a candidate; no random numbers are read).

**The scoring constant ties the model to `bonus-plus-tricks`.** Under that rule a hand scores `tricks + 10` when the bid is met and `tricks` otherwise, so expected points for a bid are exactly `E[tricks] + 10 × P(made)`. The two heads learn the scoring-independent parts, and the rule enters only through the constant 10 (`SCORE_BONUS` in `src/players/models/bid-q4-model.ts`). That is why `tree-bid-v4` assumes this scoring and is meant to be seated only for `argentina-fidepo`; the other presets keep `random`.

The feature set grows from 43 numbers to 49. The six new ones (`FEATURE_NAMES_V3`, `src/players/features/bid-features-v3.ts` and `ml/bid-model/src/bid_model/features_v3.py`):

| Feature | Meaning |
|---|---|
| `trump_run` | Length of the longest run of consecutive ranks (2..10, J, Q, K, A) held in the trump suit; 0 with no trump or none held |
| `top_trump_run` | Trumps held in an unbroken sequence from the ace down (A, K, Q gives 3); 0 if the ace is not held |
| `n_ak_suits` | Off-suits in which the hand holds both the ace and the king |
| `n_low_cards` | Cards of rank 2 to 6 in the hand |
| `bid_spread_before` | Population standard deviation of the bids already made; 0 with fewer than two bids |
| `last_bid_before` | Bid of the seat immediately before this one; 0 for the first bidder |

The vector order works this way because the model input is built from two parts: positions 1 to 38 are the situation features of v2 in their old order, 39 to 44 are the six new ones, and 45 to 49 are the five candidate-dependent features of v2 (`bid`, `bid_minus_est`, `bid_minus_unclaimed_pb`, `bid_minus_fair`, `bid_ratio`). Only the last five change with the candidate bid, so the feature function computes the first 44 once per decision and `bidCandidateFeaturesV3(x, bid)` fills the tail. With no trump card, `trump_run` and `top_trump_run` are 0 and every suit counts as an off-suit for `n_ak_suits`. TypeScript and Python agree to 1e-9 on `tests/fixtures/bid-q4-features.json` (240 real situations); a model whose stored `features_version` differs from the code's is refused at load.

### 9.2 Where it came from

- **Data round 4.** 250,000 games of `argentina-fidepo` (62,500 for each of 3, 4, 5 and 6 players), every seat playing `tree-bid-v3-explore+plan-play-v1`, recorded with `--record bids` (26.25 M bid rows). The made-bid rate of the data is 45.1 / 52.6 / 58.0 / 62.1 % at 3 / 4 / 5 / 6 players. Generation took about 6 h 45 min.
- **`tree-bid-v3-explore`.** A data-generation strategy that bids like `tree-bid-v3` but, in 40 % of bids, moves the chosen target by −2, −1, +1 or +2 (clamped to 0..cards) and picks the nearest legal bid, ties to the lower. It uses the same constant and the same random-number use as `tree-bid-v2-explore`, because exploration is what shows the model what happens when a seat bids away from its best guess. It exists only to generate data and is never seated.
- **The play policy it is trained for.** `tree-bid-v4` stores `play_policy` (`plan-play-v1`) in its model file, and the data was played with that policy. **A Q model is trained for one play policy and is only valid as `tree-bid-v4+<that policy>`, because the points a bid earns depend on how the cards are played afterwards** (§8.1: `tree-bid-v2+plan-play-v1` failed for exactly this reason). If the card-play policy changes, regenerate the data with it and retrain.
- **Splits.** Games, never rows, go to train / validation / test (80 / 10 / 10) by `fnv1a32(game_id) % 100`, because the rows of one game are strongly correlated and a row split would overstate quality. Features use only what the seat sees when it bids; the extractor never reads `hidden_*` columns.

### 9.3 Regenerate and retrain

Commands run for the shipped model (data generation and training are long: cited here, not meant to be rerun casually).

```sh
for n in 3 4 5 6; do   # S = n copies of tree-bid-v3-explore+plan-play-v1, comma separated
  pnpm generate-data run --run-id q4-${n}p --players $n --games 62500 --shard-size 5000 \
    --record bids --strategies $S
  pnpm generate-data validate --run-id q4-${n}p
done
cd ml/bid-model
OMP_NUM_THREADS=1 uv run bid-model q4-extract --run-id q4-3p --run-id q4-4p --run-id q4-5p \
  --run-id q4-6p --out ../../.data/features/q4
OMP_NUM_THREADS=1 uv run bid-model q4-train --features ../../.data/features/q4 \
  --out ../../.data/models/q4 --run-id q4-3p --run-id q4-4p --run-id q4-5p --run-id q4-6p \
  --report-variants
OMP_NUM_THREADS=1 uv run bid-model q4-export --model ../../.data/models/q4/q4-model.json \
  --features ../../.data/features/q4 --out ../../src/players/models/bid-q-v4.json \
  --fixture ../../tests/fixtures/bid-q4-predictions.json
```

To check the grammar cheaply, run one count with `--games 4 --shard-size 4` and `--out` pointing at a scratch directory (then `pnpm generate-data validate --run-id <id> --out <dir>`); every `bid-model` subcommand also prints its options with `--help`.

- **`q4-extract`** keeps the played bid of every decision (one row per bid, all 49 feature columns, `hand_tricks_won`, `hand_points`, `made`) from rows whose `play_mode` is empty or `to-bid`, and drops `natural` rows. This works this way because the recorder writes an empty `play_mode` for `tree-bid-v3*` strategies, so requiring `to-bid` would keep no rows at all; `natural` rows are baseline bids not chosen by a model. `--fraction` (default 0.4) subsamples rows; the real run kept 10,500,307 of 26,250,000.
- **`q4-train`** fits head T on `hand_tricks_won` and head M on `made` for every cell of the grid `max_iter` in {400, 800}, `max_leaf_nodes` in {31, 63, 127}, `learning_rate` in {0.05, 0.08} (`min_samples_leaf` 200, `l2_regularization` 1.0, `early_stopping=False`, so the number of iterations is chosen on the game-level validation split and never on scikit-learn's internal random split). It then scores every (T, M) pair as `validation MSE(T) + validation log loss(M)`, keeps only pairs whose exported file is at most 2,000,000 bytes, and picks the lowest score (ties: the smaller file, then the earlier cell). This works this way because the two heads are used together, so the pair is what must be good and what must fit the size cap. Features are cast to 32-bit floats before every fit, and each exported threshold is the largest 32-bit float not above scikit-learn's threshold, so the TypeScript comparison `Math.fround(x) <= threshold` gives exactly scikit-learn's answer. It writes `q4-model.json`, `q4-metrics.json` and `q4-estimators.joblib`. `--report-variants` adds the attribution report of §9.6. The command exits 1 and writes `train-failed.txt` when no pair fits the size cap, or when the offline gate (§9.6) fails. `--grid-small`, `--max-bytes` and `--v3-model` are test and tooling knobs.
- **`q4-export`** reads the selected estimators saved by `q4-train` (it never refits, which would take hours), writes the model JSON and a fixture of 200 situations with scikit-learn's predictions for both heads, reloads the written file and compares 10,000 rows of the test split (read from `--features`) against scikit-learn within 1e-9, head M on its raw log-odds score rather than `predict_proba`. A mismatch deletes both outputs and exits 1. Run `q4-train` and `q4-export` on the same machine and output directory. `--features` is needed because the check reads the test split.
- **Determinism.** With the same rows, seed (default 1), pinned scikit-learn (`~=1.7.0` in `ml/bid-model/pyproject.toml`) and `OMP_NUM_THREADS=1`, two runs of `q4-train` write byte-identical `q4-model.json`. The guarantee is only made with `OMP_NUM_THREADS=1`.
- **The model file** `src/players/models/bid-q-v4.json` (schema `bid-q4`) holds `features_version` (3), `play_policy`, `trained_on` (run ids), the two heads (each `base_score` plus trees in the node layout of `bid-q-model.ts`; head M stores the raw log-odds sum and the strategy applies the logistic function) and the 49 `feature_names`. `parseBidQ4Model` validates every field and throws `BidQ4ModelError` on a missing field or a `features_version` other than the code's. The strategy throws `UnsupportedDeckError` on any non-`french-52` card.

### 9.4 Evaluate

```sh
pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1 --games 2000
```

`--players` defaults to all four counts (3 to 6); `--seed-prefix` defaults to `eval-q`. Both names are composite or plain strategy names checked by the registry; a bad name prints `eval-bids-q: unknown strategy <name>` and exits 1 before any game. Without `--baseline` and `--candidate` the command behaves as in §7.3 (`--model`). The run takes about an hour (62 min for the real run).

**What the gate measures.** Tables are mixed: seats alternate between candidate and baseline, the parity flips every game, and both sides see the same seeded deals. For each game the _paired difference_ is the mean points per seat of the candidate seats minus the mean points per seat of the baseline seats (made-bid rate likewise). With `g` games, the 95 % interval is the mean of those differences ± 1.96 × sd / √g. A player count passes when the **lower end of the points interval is above 0** and the made-bid difference is not negative; the gate is met only when all four counts pass. The last line is `gate: met`, `gate: not met (failing: 3p, …)` or `gate: not evaluated (partial run)` (when `--players` leaves out a count). When the candidate model's `play_policy` differs from the policy in the candidate's composite name, the command prints `play-policy mismatch: model <x>, composite <y>` and the gate is `not met`; the mismatch outranks a partial run, which outranks failing counts. This works this way because a Q model is only valid with the play policy it was trained for (§9.2). The exit code is 0 whatever the verdict, so read the last line.

### 9.5 Results: the paired evaluation

2,000 games per player count, `tree-bid-v4+plan-play-v1` against `tree-bid-v3+plan-play-v1`, seed prefix `eval-q`, run once:

| Players | Made-bid v4 | Made-bid v3 | Made-bid difference, pp [95 %] | Points per seat per game, v4 − v3 [95 %] | Cell |
|---|---|---|---|---|---|
| 3 | 51.7 % | 50.7 % | +1.1 [+0.6, +1.5] | +1.4 [−0.2, +3.1] | fail |
| 4 | 60.9 % | 60.8 % | +0.1 [−0.3, +0.6] | −0.5 [−1.6, +0.7] | fail |
| 5 | 67.8 % | 67.5 % | +0.3 [−0.1, +0.8] | +0.2 [−0.7, +1.0] | fail |
| 6 | 72.8 % | 73.1 % | −0.3 [−0.6, +0.1] | −0.4 [−1.1, +0.2] | fail |

Final line: `gate: not met (failing: 3p, 4p, 5p, 6p)`. Every points interval contains 0. The 3-player result is the closest (+1.4 points, lower end −0.2) and the only made-bid difference whose interval excludes 0; at 4 and 6 players the point estimates are even slightly negative. In play, `tree-bid-v4` is statistically indistinguishable from `tree-bid-v3`.

### 9.6 Results: offline quality, attribution, cost

**Offline gate.** On the test split (1,048,130 rows of the played bid; games never used in training) the test MSE of the predicted points `T + 10 × M` against the realized hand points is **17.5505** for `tree-bid-v4` and **17.6270** for the `tree-bid-v3` model on the same rows. `q4-train` requires the first to be strictly lower, and it is, by 0.077 (0.4 %), a small margin. Head M log loss is 0.5375. Calibration of head M by decile of predicted made-probability is close: the gap between predicted and observed made rate is at most 0.0071 in every decile (0.0001 at the median), well under the 0.02 target.

**Attribution.** `q4-train --report-variants` retrains simpler variants on the same data and split so that the gain has a named cause:

| Variant | What it is | Test MSE |
|---|---|---|
| A | v3 recipe (one regression head on points, 43 v2 features) retrained on the round-4 data | 17.5746 |
| B | A with the six new features | 17.5837 |
| C | Two heads, 49 features (the shipped candidate) | 17.5505 |

Reading it: of the 0.077 gain over `tree-bid-v3`, about 0.052 appears already in A, that is, from retraining on the new data alone; the two heads add about 0.024 over A; the new features did not help by themselves (B is slightly worse than A). The offline margin is small and the new features, one of the main ideas, show no measurable offline value in this experiment.

**Chosen model.** The joint grid had 144 (T, M) pairs; only 4 fit the 2,000,000-byte cap. The pair selected uses the same cell for both heads (400 iterations, 31 leaves, learning rate 0.08). The file is 1,828,919 bytes and all bundled model files together are 3,895,768 bytes (cap 5,000,000). The larger cells of the grid did not fit the cap.

**Decision time.** 10,008 seeded six-player bidding decisions on the hand size with the most legal bids (8 cards, 9 legal bids), timed in-process: `tree-bid-v4` p50 0.37 ms, p95 0.41 ms; `tree-bid-v3` p50 0.15 ms, p95 0.17 ms. Both are far under the 5 ms target. (`pnpm bench-moves` measures HTTP move latency, not bid decisions, so this was a throwaway script that is not in the repository.)

**Training cost.** On a 10-core Apple Silicon machine with 64 GB, `OMP_NUM_THREADS=1`: `q4-extract` 2 min 29 s and 3.6 GB; `q4-train --report-variants` 7 h 41 min and 19.1 GB peak; `q4-export` 10 s and 10 GB. Generating the data took about 6 h 45 min. Single-threaded training is what makes the output byte-identical, and the variant fits add to the time. A retraining session is an overnight job.

### 9.7 Outcome

- **The evaluation that decides seating was not met.** `argentina-fidepo` kept `tree-bid-v3+plan-play-v1` (today's seating is in §10.4). This works this way because seating is a code change made only after the paired evaluation shows an improvement (lower end of the interval above 0 at every player count), not because a model scores better offline.
- **`tree-bid-v4` is registered, not seated.** It can be named in `pnpm simulate --strategy tree-bid-v4+plan-play-v1`, in `eval-bids-q` and in generator runs. New games and stored games are not affected; `tree-bid-v1`, `tree-bid-v2` and `tree-bid-v3`, their model files and the stored-game strategy names are unchanged.
- **Not a regression either.** The evaluation found no difference, positive or negative, that the sample can resolve. 2,000 games per count give intervals of about ±0.7 to ±1.7 points; an improvement smaller than that would not be detected.

The experiment shows that a second self-play round, two heads and six extra trump-sequence, low-card and bid-pattern features did not produce a measurable gain over `tree-bid-v3` with the same card play, within the 2,000-game evaluation. It does not show why. Untested explanations include that the size cap forced small trees, that the offline target (predicted points on rows played by `tree-bid-v3-explore`) rewards things the table play does not, and that `tree-bid-v3` was already close to what this model family can learn from this kind of data.

### 9.8 Limitations

- **Self-play evidence only.** The data, the offline score and the paired evaluation all come from AI seats playing each other; nothing was measured against people (a mixed table of two AIs is a proxy for play against humans only in a weak sense).
- **Off-policy comparison offline.** The test rows were played by `tree-bid-v3-explore` (with 40 % exploration), not by `tree-bid-v3` or `tree-bid-v4`. The offline MSE of both models is computed on those rows, so it measures prediction of that data, not bidding strength. This is why the paired evaluation, not the offline number, decides seating.
- **Small offline margin and a one-run evaluation.** The offline gain is 0.4 %; the gate was run once with the default seed prefix, so a different prefix would give somewhat different intervals.
- **One scoring rule, one deck, one preset.** `bonus-plus-tricks` with bonus 10 (the constant is in the strategy) and the `french-52` deck; a Spanish-deck card throws `UnsupportedDeckError`. Other presets keep `random`.
- **One play policy.** Valid only as `tree-bid-v4+plan-play-v1`; with another card play it must be retrained, and `eval-bids-q` reports a `play-policy mismatch`.
- **Size caps.** A model file is limited to 2,000,000 bytes and all bundled models to 5,000,000 (since raised to 10,000,000 bytes to make room for the card-play models, [`card-play-model.md`](./card-play-model.md) §9). Only 4 of 144 grid pairs fit, so larger ensembles were never tried.
- **Training cost.** 7 h 41 min and 19 GB for one training session, about 14 h with data generation. Fine for a rare retraining, expensive for experiments.
- **A fixed extractor rule.** `q4-extract` drops rows with `natural` play mode. A future strategy that records that mode for its own bids would be dropped by design.


## 10. The per-player-count bid models (`tree-bid-v5`, `tree-bid-v5-hybrid`)

Spec 21. The hypothesis: `tree-bid-v3` is one model for every table size (`n_players` is just one input), so a model trained only on tables of one size should bid better at that size.

### 10.1 What was built

- **Data.** 250,000 games of `argentina-fidepo` (62,500 for each of 3, 4, 5 and 6 players), every seat `tree-bid-v3-explore+plan-play-v1`, `--record bids`, run ids `pc1-3p` .. `pc1-6p` (the round-4 recipe of §9.2, regenerated because those datasets were not kept). Extracted with `q4-extract` (10,504,826 rows kept, about 2.6 M per count).
- **Models.** `tree-bid-v5` is four `gbm-q` models (`src/players/models/bid-q-v5-{3,4,5,6}p.json`, about 1.8 MB each), the v3 recipe (one regression head on hand points, the 43 v2 inputs) trained per count: 400 trees, at most 63 leaves, learning rate 0.08, minimum 200 rows per leaf, float64 features so the TypeScript comparison is exact. The strategy picks the model by the number of seats (`createQBidByCountStrategy`) and throws for any other count. Fixture: `tests/fixtures/bid-q-v5-predictions.json` (160 rows, parity within 1e-9).
- **`tree-bid-v5-hybrid`** uses the v5 models at 3 and 4 players and the `tree-bid-v3` model at 5 and 6 players (identical to v3 there).

### 10.2 Offline result (test split, MSE of predicted hand points, same rows and split for every row)

| Model | 3p | 4p | 5p | 6p |
|---|---|---|---|---|
| Pooled, 400 trees x 31 leaves (v3 recipe) | 20.708 | 18.798 | 16.489 | 14.176 |
| Per count, 400 x 31 | 20.645 | 18.769 | 16.450 | 14.108 |
| Per count, 400 x 63 (shipped) | 20.607 | 18.731 | 16.415 | 14.090 |
| Per count, 800 x 63 (not shipped) | 20.592 | 18.717 | 16.399 | 14.084 |

The gain is small (about 0.5 %) and uniform across counts. It did not predict the play result (below), as for v4.

### 10.3 Evaluation in play

`pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate <name>+plan-play-v1`, files in `specs/21-per-count-bid-plan-artifacts/evaluation/`.

First run, `tree-bid-v5`, 2,000 games per count, seed prefix `eval-q` (gate not met, failing 5p and 6p): points per seat per game v5 - v3 = +3.0 [+1.3, +4.7] at 3p, +1.2 [+0.1, +2.3] at 4p, +0.5 [-0.3, +1.4] at 5p, -0.2 [-0.9, +0.4] at 6p.

The hybrid was chosen after seeing that run, so it was confirmed on fresh seeds: `tree-bid-v5-hybrid`, 4,000 games at 3 and 4 players, seed prefix `confirm-h`:

| Players | Made-bid diff, pp [95 %] | Points per seat per game v5-hybrid - v3 [95 %] | Cell |
|---|---|---|---|
| 3 | +1.0 [+0.7, +1.4] | +3.3 [+2.1, +4.5] | pass |
| 4 | +0.4 [+0.1, +0.7] | +0.9 [+0.1, +1.7] | pass |
| 5, 6 | not run | identical to v3 by construction | - |

`eval-bids-q` prints `gate: not evaluated (partial run)` because only two counts were run; the seating criterion (lower end of the points interval above 0, made-bid difference not negative) was applied by hand to these two counts.

### 10.4 Outcome and limits

- **Seated.** `GameService.createGame` seats `tree-bid-v5-hybrid` as the bid of `argentina-fidepo`, today in the composite `tree-bid-v5-hybrid+plan-play-v3`. Stored games keep their strategy names.
- **Trained on older card play.** The models of the hybrid learned from `plan-play-v1` play (v3 and v5 both), while the cards are now played by `plan-play-v3`, which may make more than the bids assume. The card-play evaluation that seated `plan-play-v3` ran with these bids ([`card-play-model.md`](./card-play-model.md) §4.5); no bid model has been retrained on `plan-play-v3` play.
- **Gain is small at 4 players** (lower end +0.1) and absent at 5 and 6, where v5 was not better than v3 with this data size. More data and larger trees were not tried (offline, 800 x 63 gained another 0.01 to 0.02).
- **Bundle size.** The bundled models now total about 13.7 MB, above the 10,000,000-byte total that spec 20 NFR-2002 set; no test enforces it. `tree-bid-v5` keeps the 5p and 6p files bundled although the hybrid does not use them.
- **Self-play evidence only**, as in §9.8. `tree-bid-v5` was trained for `plan-play-v1`, the policy its data was played with.
