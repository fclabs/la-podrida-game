# Spec 15 — Bid model: 1,000,000-game dataset, feature extraction and a decision-tree bid predictor

Status: READY (review-spec: discovery, delta, readiness; ledger in `15-bid-model.review.md`)
Parents: `specs/04-players-frozen.md` (players, strategies, `runAiLoop`), `specs/12-data-generation-frozen.md` (generator, row schemas, shards, resume), `specs/14-default-ruleset-update.md` (the current `argentina-fidepo` plan: 1→max→1 with three max hands, no trump on max hands), `specs/07-game-service-frozen.md` (seat creation). Frozen specs are never edited; this spec supersedes the stated behavior. Requirement numbers use the 15xx range; parent requirements are cited as "per spec NN FR-xxx".
Related: `docs/__future__/data-generation.md` (proposal; stages S1 "heuristic" and the training side).

## 1. Purpose

Today an AI seat is `random`: it picks a bid uniformly among the legal bids, so it makes its bid in about 15 % of the hands. The owner wants AI seats that decide *how many tricks to ask for* (*basas a pedir*) from three things: the strength of the hand, what the players before them already asked, and how many tricks are left unclaimed given the number of cards dealt. This spec builds that in three steps. (1) Play 1,000,000 seeded all-AI games with a simple heuristic strategy and record every bid with the state it was made in and how many tricks that seat then took. (2) Extract features from the raw rows in Python. (3) Train a decision-tree regressor in Python that predicts the tricks a seat will take, export it as a JSON file, and evaluate it inside the game (TypeScript) as a new strategy that bids from the tree. The acceptance goal is a higher made-bid rate than `baseline-v1-tobid`, which plays its cards the same way. The people who benefit are players of the default game (a better opponent) and developers (a repeatable offline pipeline).

## 2. Scope

**In**

- A new `baseline-v1` strategy (heuristic bid, heuristic card play) used to produce data, plus `baseline-v1-tobid` (same bids, always plays to its bid), the comparison point of the evaluation.
- Generator extension: `--record bids` (bid rows only), a `play_mode` column, per-seat strategies already supported; schema and generator version bumps.
- Four dataset runs totalling 1,000,000 games (3, 4, 5 and 6 players, 250,000 each) with `argentina-fidepo`.
- A Python project `ml/bid-model/` with three commands: `extract` (features), `train` (decision tree) and `export` (JSON model).
- A TypeScript strategy `tree-bid-v1` that bids from the exported model and plays like `baseline-v1`, registered in the strategy registry.
- An evaluation script `pnpm eval-bids` comparing bid quality of `tree-bid-v1`, `baseline-v1` and `random` in paired games.
- New `argentina-fidepo` games created by `game-service` seat their AI players with `tree-bid-v1`; other presets keep `random`.

**Out**

- Card-play learning. Card play stays heuristic (`baseline-v1` rules); only the bid is learned.
- Iterating the loop (retraining on the model's own games), mixed tables during data generation, exploration noise, boosted trees, neural networks.
- Running Python in production or in CI of the app: the app never imports or spawns Python (BR-1506).
- Changing `random`, `pnpm simulate`, the engine, the score engine, the HTTP API, the UI, or the stored games (a game already stored keeps the strategy names in its seats).
- Parquet output from the generator (the Python side converts), uploading datasets anywhere, committing datasets.
- Any deck other than `french-52`: `baseline-v1`, `baseline-v1-tobid` and `tree-bid-v1` support only `french-52` (FR-1555), and `game-service` seats them only in `argentina-fidepo` games (FR-1557). `gamerules`, `mexico-bazas` and `spain-ludoteka` keep `random`.

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Developer | Runs the generator, the Python pipeline and the evaluation; commits the exported model | Runs `pnpm generate-data`, `uv run bid-model …`, `pnpm eval-bids` |
| AI player | Seats created by `game-service` | Bids with `tree-bid-v1`; picks only from `legalMoves` |
| Human player | Seat 0 | Unchanged; plays against the new AI |

## 4. Functional requirements

Priorities: **M** Must · **S** Should.

### 4.1 `baseline-v1` strategy

- **FR-1500 (M)** Given a bidding decision, when `baseline-v1` or `baseline-v1-tobid` chooses, then it computes `est` = Σ over the cards of `yourHand` of the card win-probability of §7.1, takes `target = clamp(roundHalfUp(est) + jitter, 0, cardsDealt)` (`roundHalfUp(x) = floor(x + 0.5)`, the only rounding used in this spec, in both languages), and returns the legal bid move whose `tricks` is closest to `target` (ties go to the lower `tricks`). `jitter` comes from exactly one call `v = rng.int(0, 99)`: `v < 70` → `0`, `70 ≤ v < 85` → `−1`, `v ≥ 85` → `+1`.
- **FR-1501 (M)** Given a playing decision with `play_mode` `natural`, when `baseline-v1` chooses, then it plays to win every trick (the "win" rule of §7.2).
- **FR-1502 (M)** Given a playing decision with `play_mode` `to-bid`, when `baseline-v1` chooses, then it applies the "win" rule while `tricksWon < bid` and the "lose" rule while `tricksWon ≥ bid` (§7.2).
- **FR-1503 (M)** Given a game id, a hand index and a seat, when `playMode(gameId, handIndex, seat)` is evaluated, then the result is `natural` when `fnv1a32("<gameId>|<handIndex>|<seat>") % 100 < 50` and `to-bid` otherwise; it is a pure function that reads no state and no RNG.
- **FR-1504 (M)** Given any state, when `baseline-v1` chooses, then the move belongs to `legalMoves`; over 1,000 seeded 5-player games played by five `baseline-v1` seats, every game ends in `game-over` with card conservation (the checks of spec 04's simulation suite).
- **FR-1506 (M)** Given the registered strategy `baseline-v1-tobid`, when it chooses, then its bids are those of `baseline-v1` and its card play is always the `to-bid` rule of FR-1502, whatever `playMode` returns. It exists so the evaluation and `tree-bid-v1` share one play policy.
- **FR-1505 (M)** Given `STRATEGY_NAMES`, when read, then it is `['random', 'baseline-v1', 'baseline-v1-tobid', 'tree-bid-v1']` (`tree-bid-v1` is registered when `src/players/models/bid-tree-v1.json` is committed), and `getStrategy('random')` is the same object as before this spec.

### 4.2 Generator extension

- **FR-1510 (M)** Given `pnpm generate-data run … --record bids`, when a game is recorded, then `decisions` contains exactly one row per bid move (`decision_type` is `"bid"` for all rows), the `games` and `hands` rows are unchanged, and the rows carry no `hidden_*` column. `--record all` is the default and behaves as in spec 12, plus FR-1511.
- **FR-1511 (M)** Given any recorded decision of a seat whose strategy is `baseline-v1`, when its row is written, then `play_mode` is `playMode(game_id, hand_index, seat)`; for a `baseline-v1-tobid` seat it is `to-bid`; for every other strategy it is `null`. The column exists in both record modes.
- **FR-1512 (M)** Given `--record bids`, when the per-game checks of spec 12 FR-1212 run, then they hold with "decisions rows equal the moves applied" read as "equal the bid moves applied", and `validate` expects `n_players × n_hands` rows per game.
- **FR-1513 (M)** Given the manifest, when a run is created, then `params` includes `record` (`"all"` or `"bids"`), and the resume guard of spec 12 compares it like the other params.
- **FR-1514 (M)** Given the code, when it is built, then `SCHEMA_VERSION` is `2` and `GENERATOR_VERSION` is `3`, and `validate` and `run` refuse a manifest with a lower version of either with the message `generate-data: run "<id>" was written by schema <s>/generator <g>; this build needs 2/3` and exit 1 without changing anything.
- **FR-1515 (M)** Given `--strategies baseline-v1,baseline-v1,…` with `--players n`, when the run starts, then the strategy name is accepted (it is registered) and `strategy_by_seat` records it.

### 4.3 The 1,000,000-game dataset

- **FR-1520 (M)** Given the four commands of §7.4 (one per player count 3, 4, 5, 6; run ids `bid-3p`, `bid-4p`, `bid-5p`, `bid-6p`; `--games 250000`, `--shard-size 1000`, `--record bids`, `--strategies` = `baseline-v1` for every seat, `--preset argentina-fidepo`, `--replay-every 100`), when all four finish, then each run's manifest has 250 `complete` shards and `validate` prints `status: OK` for each.
- **FR-1521 (M)** Given an interrupted run, when the same command is run again, then spec 12's resume applies (only non-`complete` shards are redone) and the final dataset equals an uninterrupted run (same SHA-256 per shard).
- **FR-1523 (M)** Given a pilot of 10,000 games per player count run with the FR-1520 parameters except `--games 10000` (run ids `pilot-3p` … `pilot-6p`, 10 shards each, default `--workers`, so it runs at the parallelism of the full runs), when `validate` has passed, then the projected totals (pilot bytes and duration × 25 per count, summed) are at most NFR-1501 and NFR-1500; if either is exceeded the full runs are not started. (A 1,000-game pilot is a single shard on one worker and would overstate the duration by the worker count.)
- **FR-1522 (S)** Given the four validated runs, when `validate` prints the distribution report, then the `made-bid rate` of each run is between 30 % and 70 % (a sanity check that the heuristic plays to its bid; `random` gets 14.5 %).

### 4.4 Python: feature extraction

- **FR-1530 (M)** Given a run directory, when `uv run bid-model extract --run-id <id> [--run-id …] --out <dir>` runs, then for every `decisions` row of `decision_type` `bid` it writes one feature row to Parquet files with the columns of §7.5, to `<dir>/natural/` when `play_mode` is `natural` and to `<dir>/bidplay/` when it is `to-bid`; rows with a `null` `play_mode` are dropped and their count is printed. `n_players` is `len(bids_so_far)`. The columns are: the keys (`game_id`, `hand_index`, `seat`), `play_mode`, the features in §7.5 order, and the label `y` = `hand_tricks_won`. The command fails with exit code 1 and a one-line message if a run's manifest is missing, its schema/generator version is not `2`/`3`, or a shard's SHA-256 differs from the manifest.
- **FR-1531 (M)** Given the extractor, when it computes a feature, then it reads only columns that exist at decision time (the "Player view" columns of spec 12 plus `play_mode` for filtering). It reads no `hidden_*` column and no label other than `hand_tricks_won` for `y` (BR-1502).
- **FR-1532 (M)** Given the same input and the same `--seed`, when `extract` runs twice, then the output files have identical contents. With `--max-rows N` (default 10,000,000) it keeps a uniform random sample of the `natural` rows, seeded by `--seed` (default 1); `--max-rows` does not apply to `bidplay`, which is kept for analysis only (BR-1503). `extract` reads one shard at a time (NFR-1502).
- **FR-1533 (M)** Given feature code that exists in Python (`features.py`) and TypeScript (`bid-features.ts`), when both run over the fixtures file `tests/fixtures/bid-features.json` (200 bid situations, each with the `BidInput` fields of §7.5 and its expected feature vector, written by `pnpm tsx scripts/make-bid-fixtures.ts` from a seeded 10-game run), then every feature equals the fixture value within `1e-9`, in both languages.

### 4.5 Python: training

- **FR-1540 (M)** Given the extracted `natural` rows, when `uv run bid-model train --features <dir> --out <dir>` runs, then it reads `<dir>/natural/`, splits rows into train/validation/test (80/10/10, by bucket `fnv1a32(game_id) % 100`: 0–79, 80–89, 90–99) (a game's rows never straddle splits; the split is a function of the `game_id` string only), fits `sklearn.tree.DecisionTreeRegressor` (squared error) for each `max_leaf_nodes` in {256, 512, 1024, 2048, 4096} × `min_samples_leaf` in {50, 200, 1000}, and keeps the model with the lowest validation MSE whose exported JSON is at most 600 KB; if no cell fits, `train` exits 1 with a one-line message. It writes the chosen model, `metrics.json` and `test-sample.parquet` (10,000 random test rows) to `--out`.
- **FR-1541 (M)** Given the chosen tree, when calibration runs, then for each `cards_dealt` value it picks the offset `δ` in {−0.5, −0.4, …, +0.5} that maximizes on the validation set the fraction of rows with `clamp(roundHalfUp(pred + δ), 0, cards_dealt) == y` (ties: smallest `|δ|`, then the lower `δ`), and stores the offsets in the model (`calibration`, one per `cards_dealt`; `0.0` when the validation set has fewer than 500 rows for it).
- **FR-1542 (M)** Given the training run, when it finishes, then it writes `metrics.json` with, on the test set: MSE, MAE, and exact-hit rate (`clamp(roundHalfUp(pred + δ)) == y`, δ = 0 for (b) and (c)) for (a) the tree, (b) `est_baseline` (the `baseline-v1` estimate, rounded, as a predictor) and (c) the per-(`n_players`, `cards_dealt`) mean of `y` from the train set; and the same three numbers per `cards_dealt`.
- **FR-1543 (M)** Given the same features and `--seed` (default 1), when `train` runs twice, then the chosen hyperparameters and the exported tree are identical.
- **FR-1544 (M)** Given the test set, when the tree's metrics are computed, then the tree's MSE is at most 90 % of the best of (b) and (c) (acceptance threshold; if not met, `train` exits 1 and `export` refuses to run).

### 4.6 Export and the `tree-bid-v1` strategy

- **FR-1550 (M)** Given a trained model, when `uv run bid-model export --model <dir> --out src/players/models/bid-tree-v1.json [--fixture tests/fixtures/bid-tree-predictions.json]` runs, then it writes the file of §7.6 and the fixture (200 rows of `test-sample.parquet`), then reloads the file and checks that its own evaluation of the 10,000 rows of `<dir>/test-sample.parquet` matches scikit-learn's `predict` within `1e-9`; a mismatch exits 1 and deletes the outputs.
- **FR-1551 (M)** Given `tree-bid-v1` and a bidding decision, when it chooses, then it builds the `BidInput` of §7.5 from the `PlayerView`, computes the features (TypeScript implementation), walks the tree to a leaf value `pred`, and returns the legal bid move whose `tricks` is closest to `clamp(pred + (calibration[cardsDealt] ?? 0), 0, cardsDealt)` (ties go to the higher `tricks`, matching `roundHalfUp` of FR-1541; a `cardsDealt` with no calibration entry uses 0.0). It makes no `rng` call.
- **FR-1552 (M)** Given a playing decision, when `tree-bid-v1` chooses, then it behaves exactly as `baseline-v1` with `play_mode` `to-bid`.
- **FR-1553 (M)** Given the TypeScript walk and `tests/fixtures/bid-tree-predictions.json` (200 feature vectors with scikit-learn predictions, written by `export`), when the walk runs, then each value equals the fixture within `1e-9`.
- **FR-1554 (M)** Given a dealer for whom the preferred bid is forbidden (the sum of all bids would equal `cardsDealt`), when `tree-bid-v1` bids, then the bid is legal (the nearest legal bid by FR-1551).
- **FR-1555 (M)** Given a view whose `yourHand` contains a card whose rank is not a `french-52` rank or whose suit is not `S`, `H`, `D` or `C`, when `baseline-v1`, `baseline-v1-tobid` or `tree-bid-v1` chooses (bid or play), then it throws `UnsupportedDeckError` (exported from `src/players/strategies/baseline.ts`) naming the card id. There is no fallback; `game-service` never seats these strategies at a table of another deck (FR-1557).
- **FR-1556 (M)** Given a model file that is missing a field or whose `features_version` differs from the code's `FEATURES_VERSION`, when the module loads, then it throws an error naming the problem (the build and the tests fail; it never falls back silently).
- **FR-1557 (M)** Given `createGame` in `game-service`, when it creates AI seats for the `argentina-fidepo` preset, then their `strategy` is `tree-bid-v1` (superseding spec 07's `'random'` for that preset), and for every other preset it stays `'random'`; a game stored before this change keeps `'random'` and still plays.

### 4.7 Evaluation

- **FR-1560 (M)** Given `pnpm eval-bids [--players n] [--games g] [--seed-prefix p]` (defaults: all of 3,4,5,6 in turn; 5,000 games each; `eval-bids`), when it runs, then for each player count it plays the same `g` seeds three times with `argentina-fidepo`: all seats `random`, all seats `baseline-v1-tobid`, and all seats `tree-bid-v1` (the last two differ only in their bid), and prints for each strategy: made-bid rate, average points per seat per game, and the paired difference of made-bid rate against `baseline-v1-tobid` with a 95 % confidence interval.
- **FR-1561 (M)** Given the evaluation at the defaults, when it finishes on the committed model, then for every player count `tree-bid-v1` has a higher made-bid rate than `baseline-v1-tobid` and the lower end of the 95 % interval of the paired difference is above 0.
- **FR-1562 (S)** Given the same evaluation, when it finishes, then the difference is at least +2.0 percentage points for 5 players.
- **FR-1564 (M)** Given a trained candidate model at any path, when `pnpm eval-bids --model <path>` runs, then `tree-bid-v1` uses that file instead of the committed one (default: the committed file), so a candidate is evaluated before it is committed. Given FR-1544 or FR-1561 is not met for the candidate, then the file is not committed, `tree-bid-v1` and the `argentina-fidepo` seating of FR-1557 are not shipped, and the work continues as a new model version (`bid-tree-v2`, BR-1501). This is a release procedure, not a runtime check: the registry never reads `metrics`.
- **FR-1563 (M)** Given a fixed `--seed-prefix`, when the evaluation runs twice, then the output is identical.

## 5. Business rules

- **BR-1500** `baseline-v1`, `tree-bid-v1` and the recording only choose among `legalMoves`; neither the strategy nor the recording changes the engine, the rules, or `random`. Rationale: the engine stays proven by spec 04's suite. Exceptions: none.
- **BR-1501** A strategy name, once released, is never changed in behavior. A change to bidding or card-play rules of `baseline-v1` creates `baseline-v2`; a new model is a new `bid-tree-vN.json` and `tree-bid-vN`. Rationale: stored games and datasets name the strategy that played them.
- **BR-1502** Training features use information a seat has when it bids: its hand, the trump card, the seat and dealer positions, the bids already made, the hand size and the player count. `hidden_*` columns and outcome labels never become features. Rationale: a model that uses them cannot run in a game.
- **BR-1503** Training labels come only from `natural` rows (`play_mode = "natural"`). Rationale: in a `to-bid` hand the seat's own bid steers how many tricks it takes, so using those rows would teach the tree its own past bids. `to-bid` rows are kept for evaluation only.
- **BR-1504** The split between train, validation and test is by `game_id`. Rationale: rows of one game share deals and opponents.
- **BR-1505** Datasets, extracted features and training outputs live under `.data/` (git-ignored); only the exported `bid-tree-v1.json` and the two fixtures are committed.
- **BR-1506** Nothing under `src/`, `app/` or `scripts/` imports from `ml/`, spawns Python, or reads `.data/` (the generator in `scripts/datagen/` excepted). `ml/` imports nothing from `src/`; the only bridge is JSON files. Rationale: the app is deployed on Vercel without Python.
- **BR-1507** The feature definitions of §7.5 are versioned by `FEATURES_VERSION` (`1`), a constant in both languages and a field of the model file.
- **BR-1508** Generator determinism (spec 12 BR-1205) holds for `baseline-v1`: rows are a function of `(preset, players, strategies, seed, record)`.
- **BR-1510** Only `argentina-fidepo` games are seated with `tree-bid-v1`, because the model and the card tables are defined and measured only for `french-52` and that preset's hand plan. Rationale: no unmeasured preset changes behavior.
- **BR-1509** `ml/` code follows the repo's Python conventions: `uv`, `ruff`, `ty` (strict typing), tests with `pytest`, no code runs at import time.

## 6. Non-functional requirements

- **NFR-1500 (generation time)** The four runs of FR-1520 take at most 8 h in total on the 10-core reference machine of spec 12 (baseline: spec 12's 100,000-game 5-player `all` run took 650 s, so about 2 h for 1,000,000 games of that kind). Measured by the `run` summary's `duration`.
- **NFR-1501 (dataset size)** The four runs together use at most 25 GB on disk (compressed shards), measured as the sum of manifest `bytes`.
- **NFR-1502 (memory and time)** `extract` streams shard by shard and completes in at most 3 h; `extract` and `train` complete on a machine with 32 GB RAM using at most 24 GB peak resident (measured with `/usr/bin/time -l`), with the default `--max-rows` of 10,000,000. `train` completes in at most 4 h on the reference machine.
- **NFR-1503 (strategy speed)** `tree-bid-v1` bid decisions take at most 0.2 ms on average (measured by timing 100,000 bid decisions from recorded views in one Node process), and the model file is at most 600 KB (a model-complexity cap: 4,096 leaves is about 8,200 nodes, about 500 KB of JSON; the deploy limit is far higher), so the bundle for the API route that plays AI turns grows by at most 600 KB. `pnpm simulate` over 1,000 5-player games with `tree-bid-v1` seats takes at most 1.3× the time of the same run with `random` seats.
- **NFR-1504 (reproducibility)** `pyproject.toml` has `requires-python = ">=3.14,<3.15"` and pins the scikit-learn minor version, and `uv.lock` is committed. A fixed seed gives the same split, the same hyperparameter choice and the same exported tree (FR-1543); the model file records the library versions and the run ids it was trained on.
- **NFR-1505 (model quality)** FR-1544 and FR-1561 are the quality thresholds.

## 7. Data & Interfaces

### 7.1 `baseline-v1` win probability per card

A card's probability is `p(card)`. Let `r` be the rank value (`2`…`10` = 2…10, `J` 11, `Q` 12, `K` 13, `A` 14). The trump suit is `trumpCard`'s suit, or none when `trumpCard` is `null` (no-trump hand); when none, every suit is "off-suit".

| Card | `p` |
|---|---|
| Trump of rank `r` | `0.1 + 0.9 × ((r − 2) / 12)²` |
| Off-suit ace | 0.75 |
| Off-suit king | 0.40 |
| Off-suit queen | 0.20 |
| Any other card | 0 |

The constants live in one exported object so tests can reference them. Rank values are for the `french-52` deck; any other deck is outside this strategy's contract (the table is not defined for it).

### 7.2 `baseline-v1` card play

Strength order of a card in a trick: trump (if any) over the led suit over other suits; within a suit, higher rank first. The current winner is the strongest card on the table.

- **Win rule.** Leading: the strongest legal card. Following: if some legal card beats the current winner, the weakest such card; otherwise the weakest legal card.
- **Lose rule.** Leading: the weakest legal card. Following: if some legal card does not beat the current winner, the strongest such card; otherwise the weakest legal card.

Ties between equal strength are broken by the legal-move order (the first in `legalMoves`). Card play draws no RNG numbers.

### 7.3 Generator command line (delta to spec 12)

```
pnpm generate-data run … [--record all|bids]      # default all
```

An invalid `--record` value prints `generate-data: --record must be all or bids` to stderr, exits 1, and writes nothing. `decisions` rows gain `play_mode` (`"natural" | "to-bid" | null`), placed after `strategy`; in `bids` mode they omit the `hidden_*` columns. Zod schemas are updated in `scripts/datagen/schema.ts`. `validate` prints `record: <all|bids>` after the `validate:` line.

### 7.4 Dataset commands

```
pnpm generate-data run --run-id bid-3p --preset argentina-fidepo --players 3 --games 250000 --shard-size 1000 --record bids --strategies baseline-v1,baseline-v1,baseline-v1
pnpm generate-data run --run-id bid-4p … --players 4 … (four seats)
pnpm generate-data run --run-id bid-5p … --players 5 … (five seats)
pnpm generate-data run --run-id bid-6p … --players 6 … (six seats)
```

Each is followed by `pnpm generate-data validate --run-id <id>`. Bid rows per game are `n_players × n_hands`: 105 (3 players), 108 (4), 105 (5), 102 (6).

### 7.5 Features (`FEATURES_VERSION = 1`)

`BidInput` (the one input of the feature functions in both languages): `{ n_players, cards_dealt, dealer, seat, trump_card (card id or null), your_hand (card ids), bids_so_far (per seat, null if not yet bid) }`, with `n_players = len(bids_so_far)`; the TypeScript strategy builds it from the `PlayerView`. Inputs: `n` = `n_players`, `D` = `cards_dealt`, `pos = (seat − dealer − 1) mod n` = the number of seats that bid before this one (0 = first bidder, `n − 1` = dealer), `B` = the non-null entries of `bids_so_far`, `trump_suit` = suit of `trump_card` (none when `null`). "Off-suit" = a suit other than `trump_suit`.

| # | Feature | Definition |
|---|---|---|
| 1 | `n_players` | `n` |
| 2 | `cards_dealt` | `D` |
| 3 | `pos` | as above |
| 4 | `is_dealer` | `pos == n − 1` (0/1) |
| 5 | `bidders_left` | `n − 1 − pos` |
| 6 | `has_trump` | 1 if `trump_card` is not null |
| 7 | `fair_share` | `D / n` |
| 8 | `sum_bids_before` | sum of `B` |
| 9 | `tricks_unclaimed` | `D − sum_bids_before` |
| 10 | `unclaimed_per_bidder` | `tricks_unclaimed / (bidders_left + 1)` |
| 11 | `max_bid_before` | max of `B`, 0 when empty |
| 12 | `mean_bid_before` | mean of `B`, 0 when empty |
| 13 | `n_zero_bids_before` | count of zeros in `B` |
| 14 | `forbidden_bid` | for the dealer, `tricks_unclaimed` when it lies in `0..D`, else −1; −1 for others |
| 15 | `n_trumps` | trumps in hand (0 when no trump) |
| 16 | `top_trump_rank` | highest trump rank value, 0 if none |
| 17 | `n_trumps_high` | trumps of rank ≥ 11 |
| 18 | `n_aces_off` | off-suit aces |
| 19 | `n_kings_off` | off-suit kings |
| 20 | `n_queens_off` | off-suit queens |
| 21 | `n_kings_alone` | off-suit kings that are the only card of their suit in hand |
| 22 | `n_voids` | suits of the deck with no card in hand |
| 23 | `n_singletons` | suits with exactly one card |
| 24 | `n_doubletons` | suits with exactly two cards |
| 25 | `longest_suit` | length of the longest suit |
| 26 | `longest_off_suit` | length of the longest off-suit |
| 27 | `hcp` | points A 4, K 3, Q 2, J 1 over the whole hand |
| 28 | `est_baseline` | the `est` of §7.1 for the hand |
| 29 | `n_top_in_suit` | number of suits in which the hand holds the ace |

Output columns: `game_id`, `hand_index`, `seat`, `play_mode`, features 1–29 in order, `y`. Types: integers for counts, 64-bit floats otherwise.

### 7.6 Model file `src/players/models/bid-tree-v1.json`

```
{
  "model_version": 1,
  "features_version": 1,
  "feature_names": [ …29 names in §7.5 order… ],
  "tree": { "feature": int[], "threshold": float[], "left": int[], "right": int[], "value": float[] },
  "calibration": { "<cards_dealt>": float, … },
  "trained_on": { "runs": string[], "rows": int, "seed": int, "sklearn": string, "numpy": string },
  "metrics": { "test_mse": float, "test_mae": float, "test_hit_rate": float }
}
```

Arrays are indexed by node, as in scikit-learn's `tree_` (`feature = -2` and `left = right = -1` mark a leaf). Walk: from node 0, go to `left` when `x[feature] <= threshold`, else `right`, until a leaf; the leaf's `value` is `pred`. Thresholds are written as float64. scikit-learn casts features to float32 before comparing, so the TypeScript walk compares `Math.fround(x[feature]) <= threshold`; the parity checks (FR-1550, FR-1553) prove it.

### 7.7 `ml/bid-model/`

```
ml/bid-model/pyproject.toml     uv project; deps: numpy, polars (reads the gzip JSONL), pyarrow, scikit-learn; dev: pytest, ruff, ty
ml/bid-model/src/bid_model/{io.py,features.py,extract.py,train.py,export.py,cli.py}
ml/bid-model/tests/
```

Commands: `extract`, `train`, `export`. Exit codes: 0 success; 1 any failure, with one `bid-model: <problem>` line on stderr.

## 8. Verification criteria

**Strategy**

- VC-1500: `baseline-v1` bid on a fixed hand (A♠ K♠ A♥ with trump ♣ and no clubs, 3 cards) with a stubbed `rng.int` returning `0` (no jitter) → target is `roundHalfUp(0.75 + 0.40 + 0.75) = 2`, and the move `bid:2` is returned.
- VC-1501: Same hand, stubbed `rng.int` returning `90` (jitter `+1`) → `bid:3`; returning `75` (jitter `−1`) → `bid:1`; legal bids `{0,1,3}` only (dealer restriction) with target 2 → `bid:1` (tie between 1 and 3, lower wins).
- VC-1502: A 1-card hand with `trumpCard: null` and the card A♠ → `est = 0.75`, `bid:1`.
- VC-1503: `playMode` over 100,000 ids `g-<i>`/hand/seat → between 49 % and 51 % `natural`; calling it twice with the same input returns the same value; the value of a fixed id equals the pinned literal in the test.
- VC-1504: Following a trick whose current winner is K♥, legal cards Q♥ and A♥: `natural` mode plays A♥ (weakest card that beats K♥); `to-bid` with `tricksWon ≥ bid` plays Q♥ (strongest card that does not beat). Legal cards A♥ and 2♥ with K♥ on the table, `tricksWon ≥ bid`: plays 2♥.
- VC-1505: Leading in `to-bid` mode with `tricksWon < bid` → the strongest card; with `tricksWon ≥ bid` → the weakest.
- VC-1506: 1,000 seeded 5-player games with five `baseline-v1` seats → all end in `game-over`, card conservation holds, no illegal move (FR-1504).
- VC-1507: `STRATEGY_NAMES` equals the list of FR-1505 and `getStrategy('random')` returns the same object as the frozen spec-04 tests expect (the spec-04 suite passes unchanged).

**Generator**

- VC-1510: Record 10 games with `--record bids`, 5 players, `baseline-v1` seats → `decisions` row count is `5 × 21 × 10 = 1,050`, all `decision_type = "bid"`, no column starts with `hidden_`.
- VC-1511: Same run with `--record all` → rows contain a `play_mode` that equals `playMode(...)` for every `baseline-v1` row and `null` in a run with `random` seats.
- VC-1512: `validate` on the `bids` run → `status: OK`, `record: bids`; a hand-edited row (changing `hand_tricks_won`) → validate exits 1 naming the check that failed.
- VC-1513: Resume with a different `--record` → exits 1 with `generate-data: run "<id>" has a different record`, no file changed.
- VC-1514: A manifest edited to `generator_version: 2` → `validate` and `run` print the FR-1514 message, exit 1, and change nothing.
- VC-1515: `--record maybe` → the usage error of §7.3, exit 1, nothing written.
- VC-1516: Two runs with the same parameters produce identical shard SHA-256 values (BR-1508).
- VC-1517: The pilot of FR-1523 (4 × 10,000 games) → projected total bytes ≤ 25 GB and projected duration ≤ 8 h, else the full runs are not started; after the full runs the actual totals meet NFR-1500 and NFR-1501.

**Dataset**

- VC-1520: After the four runs, each `validate` prints `status: OK` and `made-bid rate` between 30 % and 70 % (FR-1520, FR-1522); the sum of games is 1,000,000.
- VC-1521: Kill a run mid-way, rerun → the final shard hashes equal those of an uninterrupted 2-shard run with the same parameters.

**Python**

- VC-1530: `extract` on a 2-shard fixture run → one feature row per bid row, 29 feature columns in §7.5 order plus keys, `play_mode` and `y`; a hand-computed row (a 3-card hand with a trump ace) matches the §7.5 definitions exactly.
- VC-1531: `extract` on a fixture whose `hidden_hands` column is deleted from the input → output is identical (the extractor ignores `hidden_*`).
- VC-1532: `extract` twice with the same seed → identical files; with `--max-rows 100` and 1,000 `natural` rows → 100 rows kept, and `to-bid` rows land in the `bidplay` set.
- VC-1533: The feature-parity fixture of FR-1533: the Python test and the TypeScript test both pass on `tests/fixtures/bid-features.json`; on a no-trump hand (`trump_card` null) `has_trump = 0`, `n_trumps = 0`, `n_aces_off` counts every ace; on a dealer row with `bids_so_far` summing to `D − 1`, `forbidden_bid = 1`.
- VC-1534: `extract` on a run with `generator_version: 2`, or with a shard whose bytes were altered → exit 1, one-line message, no output written.
- VC-1535: `train` on a small synthetic feature set where `y` is a known function of one feature → the tree recovers it (test MSE below 0.01); the split puts all rows of any `game_id` in one split.
- VC-1536: `train` twice with the same seed → identical `metrics.json` and identical exported tree (FR-1543).
- VC-1537: A trained tree whose test MSE is above 90 % of the best comparison predictor → `train` exits 1 and `export` refuses with a one-line message.
- VC-1538: Calibration: on a validation set where the tree under-predicts by 0.4 for `cards_dealt = 5`, the chosen offset for 5 is greater than 0 and the hit rate with calibration is at least the hit rate without it on the validation set; a `cards_dealt` with fewer than 500 rows gets `0.0`.
- VC-1539: `export` on the trained model → file validates against §7.6, the self-check of 10,000 test rows matches within `1e-9`, and a corrupted self-check (a test that edits one threshold in memory) exits 1 and leaves no output file.

**TypeScript model and integration**

- VC-1550: The prediction fixture of FR-1553 passes (200 rows within `1e-9`).
- VC-1551: `tree-bid-v1` on a recorded 5-player view → the bid equals `argmin |tricks − clamp(pred + δ)|` computed in the test from the fixture's `pred`; `rng` is a spy and records zero calls.
- VC-1552: Dealer view where the preferred bid is forbidden (sum of previous bids `= D − 2` and preferred bid 2) → the returned move is in `legalMoves` and is `bid:1` or `bid:3`, whichever is nearest to the preferred value, higher on ties.
- VC-1553: A view whose hand holds the spanish-40 card `"RO"` → each of the three strategies throws `UnsupportedDeckError` whose message contains `RO`, for a bid and for a play decision.
- VC-1558: `getStrategy('baseline-v1-tobid')` on a hand/trick where `playMode` is `natural` → plays by the `to-bid` rule (the same card as `tree-bid-v1` on that view); its bid equals `baseline-v1`'s for the same `rng` stream; a `tree-bid-v1` playing decision equals `baseline-v1-tobid`'s on 1,000 recorded views (FR-1506, FR-1552).
- VC-1554: Load the module with `features_version: 2` in the JSON, and with the `tree` field deleted → each throws an error whose message names the problem.
- VC-1555: `createGame` for `argentina-fidepo` → every AI seat has `strategy: 'tree-bid-v1'`; for each of the other three presets → every AI seat has `strategy: 'random'`; a stored game fixture with `strategy: 'random'` still loads and plays to the end; spec 07's tests pass, with the single assertion on the seat strategy updated.
- VC-1556: 1,000 seeded games for each player count 3–6, five `tree-bid-v1` seats → all end in `game-over` with card conservation and no illegal move.
- VC-1557: Bid-time benchmark: 100,000 recorded views → mean bid time ≤ 0.2 ms; the committed model file is ≤ 600 KB (NFR-1503); `pnpm simulate` with `tree-bid-v1` seats is ≤ 1.3× the `random` time over 1,000 5-player games.

**Evaluation**

- VC-1560: `pnpm eval-bids --players 5 --games 200 --seed-prefix t` → prints the three strategy lines (`random`, `baseline-v1-tobid`, `tree-bid-v1`) and the paired difference with its interval in the fixed format of §7.8; running it twice gives identical stdout (FR-1563).
- VC-1561: `pnpm eval-bids` at the defaults on the committed model → for each of 3, 4, 5, 6 players `tree-bid-v1` has a higher made-bid rate than `baseline-v1-tobid` and the interval's lower end is above 0 (FR-1561); 5-player difference ≥ +2.0 points (FR-1562, Should).
- VC-1563: End-to-end smoke test (a test with a 120 s timeout): generate 20 games per player count with `--record bids`, `extract`, `train` with a one-cell grid and a relaxed FR-1544 (flag `--smoke`, defined for `train` and `export`: relaxes FR-1544 and uses `min(requested, available)` rows for the samples and checks of FR-1540 and FR-1550), `export` to a temporary path, load that file in the TypeScript strategy, and play a 5-player game with `tree-bid-v1` seats to `game-over` with no illegal move.
- VC-1564: `pnpm eval-bids --players 3 --games 50 --seed-prefix t --model <path to a different valid model file>` → the `tree-bid-v1` line differs from the run with the committed model, and the committed file is unchanged; `--model` with a missing path → one-line error `eval-bids: model not found: <path>`, exit 1.
- VC-1565: `train` on rows where half have `play_mode` `to-bid` (in `bidplay`) → the trained rows are exactly those of `natural/` (BR-1503); `metrics.json` has the keys for the three predictors and per-`cards_dealt` numbers (FR-1542); an 80/10/10 split on 10,000 distinct `game_id` gives each split within ±1 point of its target share (FR-1540).
- VC-1566: Governance checks: a test greps `src/`, `app/` and `scripts/` outside `scripts/datagen/` for `ml/`, `child_process` use with `python`, and `.data` → none (the generator under `scripts/datagen/` legitimately reads and writes `.data/`); `git check-ignore .data/x` succeeds and the two fixtures are tracked; `uv run ruff check`, `uv run ty check` and `uv run pytest` pass in `ml/bid-model/` (developer-run, not part of the app's CI) (BR-1505, BR-1506, BR-1509); a golden test pins the `baseline-v1` bid for 5 fixed hands and the `playMode` value of 5 fixed ids (BR-1501); `trained_on` in the model file lists the run ids and library versions, and `pyproject.toml` has the NFR-1504 constraints.
- VC-1562: `pnpm eval-bids --players 2` → one-line error `eval-bids: --players must be 3..6`, exit 1.

### 7.8 `pnpm eval-bids` output

```
eval-bids: players <n>  games <g>  seed-prefix <p>
random:             made-bid <x.y>%  points/seat/game <x.y>
baseline-v1-tobid:  made-bid <x.y>%  points/seat/game <x.y>
tree-bid-v1:        made-bid <x.y>%  points/seat/game <x.y>
tree-bid-v1 − baseline-v1-tobid: made-bid <+x.y> pp  95% CI [<+x.y>, <+x.y>]
```

The paired difference is computed per game (made-bid rate of the tree table minus that of the baseline table on the same seed); the interval is the mean ± 1.96 standard errors over games. Exit codes: 0 success; 1 usage error.

## 9. Assumptions

- Python 3.14 and `uv` are available (they are on the reference machine). scikit-learn's `DecisionTreeRegressor` is the only tree implementation used.
- Training on `natural` rows (tricks taken when trying to win every trick) is a proxy for what a seat can win; the final AI plays to its bid, so the model slightly over-predicts. The `calibration` offsets only correct rounding and regression-to-the-mean bias inside the `natural` distribution; they cannot correct the natural/to-bid shift. The evaluation (FR-1561) is the only check on that shift. A second pass trained on the tree's own games is a later spec.
- 250,000 games per player count are enough: about 25 million bid rows per count (about 12 million `natural`), far more than 4,096 leaves need; training on at most 10 million rows keeps memory bounded.
- `argentina-fidepo` is the only preset whose hand plan is in the data, so it is the only one seated with `tree-bid-v1` (FR-1557, BR-1510).
- The play-mode mix is kept on purpose: if every seat tried to win every trick, other players' bids would not change a seat's tricks and the bid-context features would carry no signal.
- Numeric thresholds (the 90 % MSE ratio of FR-1544, +2.0 pp of FR-1562, the 30–70 % band of FR-1522, the hyperparameter grid, 1,000,000 games) are tunable starting points chosen by the owner; only the structure is normative. About 80 % of the generated `natural` rows go unused by the first training; the surplus is for later iterations.
- The frozen game-service tests assert the seat strategy `'random'` in one place; FR-1557 updates that assertion for `argentina-fidepo` only.
- `fnv1a32` is the standard 32-bit FNV-1a over the UTF-8 bytes of the string.

## 10. Open questions

None.
