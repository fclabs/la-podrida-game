# Frozen: Spec 15 — Bid model: 1,000,000-game dataset, feature extraction and a decision-tree bid predictor

Source: `specs/15-bid-model.md` (plan `specs/15-bid-model-plan.md`, review ledger `specs/15-bid-model.review.md`)
Status: SHIPPED
Frozen: 2026-12-01
PR / commit: https://github.com/fclabs/la-podrida-game/pull/25 (`a532c50`). Later work built on it: `tree-bid-v2` (#26, `52abb2b`) and `tree-bid-v3` (#30); see `docs/bid-model.md` §7–§8. The seated bid is now `tree-bid-v3`; `tree-bid-v1` and `tree-bid-v2` stay registered unchanged.

## Purpose

Today an AI seat is `random`: it picks a bid uniformly among the legal bids, so it makes its bid in about 15 % of the hands. The owner wants AI seats that decide *how many tricks to ask for* (*basas a pedir*) from three things: the strength of the hand, what the players before them already asked, and how many tricks are left unclaimed given the number of cards dealt. This spec builds that in three steps. (1) Play 1,000,000 seeded all-AI games with a simple heuristic strategy and record every bid with the state it was made in and how many tricks that seat then took. (2) Extract features from the raw rows in Python. (3) Train a decision-tree regressor in Python that predicts the tricks a seat will take, export it as a JSON file, and evaluate it inside the game (TypeScript) as a new strategy that bids from the tree. The acceptance goal is a higher made-bid rate than `baseline-v1-tobid`, which plays its cards the same way. The people who benefit are players of the default game (a better opponent) and developers (a repeatable offline pipeline).

## What it does

- `baseline-v1` bids `clamp(roundHalfUp(est) + jitter, 0, cardsDealt)` (`est` = Σ card win-probabilities; jitter 0 / −1 / +1 with 70/15/15 % from one `rng.int(0,99)`), picking the legal bid nearest the target (ties to the lower). `roundHalfUp(x) = floor(x + 0.5)` everywhere, both languages.
- `baseline-v1` plays "win" in `natural` mode and "win while `tricksWon < bid`, else lose" in `to-bid` mode; `playMode(gameId, handIndex, seat)` is `fnv1a32("<gameId>|<handIndex>|<seat>") % 100 < 50 ? natural : to-bid`, a pure function.
- `baseline-v1-tobid` bids like `baseline-v1` and always plays `to-bid`; `tree-bid-v1` plays like it. `STRATEGY_NAMES` was `['random','baseline-v1','baseline-v1-tobid','tree-bid-v1']`; `random` is unchanged.
- Generator: `--record all|bids` (bids = one row per bid move, no `hidden_*` columns); a `play_mode` column (`natural`/`to-bid`/`null`) after `strategy`; manifest `params.record` guarded on resume; `SCHEMA_VERSION` 2 / `GENERATOR_VERSION` 3, older manifests refused.
- Dataset: four runs `bid-3p..bid-6p`, 250,000 games each, `argentina-fidepo`, all seats `baseline-v1`, `--shard-size 1000`; validated, resumable, made-bid rate 30–70 %.
- Python `ml/bid-model/` (`extract`, `train`, `export`): features (§7.5) from decision-time columns only; label `y` = `hand_tricks_won`; `natural` rows train, `to-bid` rows go to `bidplay` for analysis; 80/10/10 split by `fnv1a32(game_id) % 100`; `DecisionTreeRegressor` grid over `max_leaf_nodes` × `min_samples_leaf`, model JSON ≤ 600 KB; per-`cards_dealt` calibration offsets; tree MSE must be ≤ 90 % of the best baseline predictor or `export` refuses; export self-checks 10,000 rows against scikit-learn within 1e-9.
- `tree-bid-v1` builds a `BidInput` from the `PlayerView`, walks the exported tree (comparing `Math.fround(x) <= threshold`), and bids the legal move nearest `clamp(pred + calibration[cardsDealt], 0, cardsDealt)` (ties to the higher); no `rng` call; dealer-forbidden bids stay legal.
- `baseline-v1`, `baseline-v1-tobid` and `tree-bid-v1` throw `UnsupportedDeckError` (from `src/players/strategies/baseline.ts`) on any non-`french-52` card; a model with a missing field or wrong `features_version` throws at load.
- `pnpm eval-bids [--players n] [--games g] [--seed-prefix p] [--model <path>]` plays paired games of `random`, `baseline-v1-tobid`, `tree-bid-v1`, printing made-bid rate, points/seat/game, and the paired difference with 95 % CI (mean ± 1.96 SE over games); gate: higher made-bid rate with CI lower end > 0 for every player count (≥ +2.0 pp at 5 players is Should); deterministic for a seed prefix.
- `GameService.createGame` seated `tree-bid-v1` for `argentina-fidepo`; other presets stay `random`; stored games keep their strategy names.

## Public interfaces / data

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

(Not copied: §7.4 dataset commands, §7.7 `ml/bid-model/` layout and exit codes, §7.8 `eval-bids` output format; read the source spec if needed. Commands: `uv run bid-model extract|train|export`, exit 0/1 with one `bid-model: <problem>` stderr line.)

## Key decisions

- Train only on `natural` rows, keep `to-bid` rows for evaluation (BR-1503): in a `to-bid` hand the seat's own bid steers its tricks, so the tree would learn its own past bids.
- Keep a 50/50 `natural`/`to-bid` mix in the data on purpose: if every seat tried to win every trick, other seats' bids would not change a seat's tricks and the bid-context features would carry no signal.
- Split by `game_id` hash (BR-1504): rows of a game share deals and opponents.
- Features use only decision-time information; `hidden_*` columns and outcome labels never become features (BR-1502).
- A released strategy name never changes behavior (BR-1501); a change creates `baseline-v2` or `bid-tree-vN`/`tree-bid-vN`. This is why v2 and v3 are new names.
- The app never imports `ml/`, spawns Python or reads `.data/` (BR-1506); the bridge is JSON files plus two committed fixtures. `.data/` is git-ignored. Rationale: Vercel deploy has no Python.
- Only `argentina-fidepo` is seated with the model (BR-1510): the model and hand plan are measured only for `french-52` and that preset.
- Calibration offsets fix only rounding and regression-to-the-mean inside the `natural` distribution; the `natural`→`to-bid` shift is checked only by the evaluation gate.
- A candidate model is evaluated with `eval-bids --model <path>` before it is committed; failing FR-1544 or FR-1561 means no commit and no seating (release procedure, not runtime).

## Known limits (still true at freeze)

- Model JSON ≤ 600 KB; `tree-bid-v1` bid ≤ 0.2 ms mean; `pnpm simulate` with the strategy ≤ 1.3× `random` time.
- Thresholds (90 % MSE ratio, +2.0 pp, 30–70 % made-bid band, grid, 1,000,000 games) were tunable starting points; only the structure is normative.
- Python 3.14, `uv`, scikit-learn minor pinned, `uv.lock` committed; `ml/` is developer-run, not in app CI.
- `FEATURES_VERSION = 1` is a constant in both languages and a field of the model file; a mismatch throws at load.
- Generator manifest versions `2`/`3` are required by `extract`, `validate` and `run`.
- The strategies support `french-52` only and throw `UnsupportedDeckError` otherwise.
- Card play is not learned here (heuristic only); later specs added `plan-play-v1` (see `specs/17-card-play-model-frozen.md`).

## Deliberately excluded

- Learned card play, iterating on the model's own games, exploration noise, boosted trees, neural networks (the boosted value model came later as `tree-bid-v2`/`v3`).
- Parquet from the generator, uploading or committing datasets, any deck other than `french-52`, changes to the engine, score engine, HTTP API, UI or stored games.
