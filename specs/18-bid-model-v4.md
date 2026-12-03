# Spec 18 — Bid model v4: two-head outcome model (`tree-bid-v4`) with new features and a second self-play round

Status: READY (review-spec: discovery, one delta and a readiness pass, no open MUST; ledger in `18-bid-model-v4.review.md`; built for `plan-play-v1` since spec 19 was cancelled)
Parents: `specs/15-bid-model-frozen.md` (features v1, tree-bid-v1, generator `--record bids`, `eval-bids`), `specs/17-card-play-model-frozen.md` (composable bid+play strategies, `plan-play-v1`, `eval-plays`, the rule that a Q model is retrained when the play policy changes), `specs/12-data-generation-frozen.md` (generator, shards, manifests). Also `docs/bid-model.md` §7 (`tree-bid-v2`, the Q model, `eval-bids-q`) and §8 (`tree-bid-v3`, the seated bid). Frozen specs are never edited. Requirement numbers use the 18xx range; parent requirements are cited as "per spec NN FR-xxx".
Sibling: `specs/19-card-play-v2.md` (`plan-play-v2`) was cancelled because its gate was not met; this spec is built for `plan-play-v1` (A-1801).

## 1. Purpose

The seated AI of `argentina-fidepo` is `tree-bid-v3+plan-play-v1`. Its bid is a Q model: 400 boosted trees (scikit-learn `HistGradientBoostingRegressor`) that predict, for each legal bid, the points the seat will score in the hand, and the seat asks for the bid with the highest prediction. That model has three known limits. (1) It regresses the *points* directly, a quantity that mixes two different things, how many tricks the seat will take and whether that number equals the bid; the "made" event is a 0/1 outcome best fitted with a classification loss. (2) Its feature set (29 hand/table features plus 9 and 5 added in v2) has no feature about trump sequences, about how many low cards the hand holds, or about the pattern of the bids already made. (3) Its training data comes from `tree-bid-v2-explore+plan-play-v1`, the previous model's own bids, and the grid of the previous training session was never widened. This spec builds `tree-bid-v4`: a model with two boosted heads (expected tricks and probability of making the bid), a larger feature set, trained on a second self-play round played by `tree-bid-v3`, and gated on a paired evaluation against `tree-bid-v3` with the same card play. The people who benefit are players of the default game (an opponent that makes its bid more often) and developers (a repeatable pipeline that attributes the gain to a cause).

## 2. Scope

**In**

- A data-generation strategy `tree-bid-v3-explore` and a fourth dataset round (`q4-3p..q4-6p`, 250,000 games) played by `tree-bid-v3-explore+<P>`, where `<P>` is `plan-play-v1` (Assumption A-1801).
- A new feature-set version: the 43 features of v2 (38 non-candidate plus 5 candidate-dependent, per `docs/bid-model.md` §7.1) plus six new ones (§7.2), in TypeScript and Python, checked against a shared fixture.
- Python commands `q4-extract`, `q4-train`, `q4-export` in `ml/bid-model/` (two heads, wider grid), with an offline quality gate and an attribution report.
- The strategy `tree-bid-v4`, its model file, registry entry and tests; seating it for `argentina-fidepo` when the gate is met.
- A paired mixed-table evaluation of two named strategies (`eval-bids-q` extended).

**Out**

- Any change to `tree-bid-v1`, `tree-bid-v2`, `tree-bid-v3`, their model files or their behavior (BR-1802).
- Card-play changes (spec 19), changes to `PlayerView`, the HTTP API, the UI, the engine or the score engine.
- Scoring rules other than `bonus-plus-tricks` (10 + tricks when the bid is made, tricks otherwise): `tree-bid-v4` is seated only for `argentina-fidepo` (BR-1805). Other presets stay `random`.
- Decks other than `french-52` (per spec 15, the strategy throws `UnsupportedDeckError`).
- A neural network, a full distribution over every trick count, per-seat opponent modelling, and any runtime (npm) dependency: `package.json` `dependencies` do not change.
- Regenerating or migrating datasets of earlier specs.

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Human player | Seat 0 of a default-preset game | Plays against AI seats that bid with `tree-bid-v4` once seated; sees no change in the UI |
| AI seat | `tree-bid-v4+<P>` composite | Chooses a bid from `legalMoves` only; reads no hidden card |
| Developer | Runs the pipeline and the evaluations | Generates data, trains, exports, evaluates |
| Releaser | Same person or a reviewer | Decides to seat the strategy only after the gate (FR-1808) is met; seating is a code change, not a runtime check (per spec 17 FR-1752) |

## 4. Functional Requirements

| ID | Priority | Requirement |
|---|---|---|
| FR-1801 | Must | **Strategy for data.** Given a `tree-bid-v3` strategy, when `getStrategy('tree-bid-v3-explore')` is called, then it returns a strategy that bids like `tree-bid-v3` but, with probability `EXPLORE_PERCENT` % (40, the same constant and the same rng use as `tree-bid-v2-explore`: explore when `rng.int(0, 99) < EXPLORE_PERCENT`, offset = uniform draw over −2, −1, +1, +2 by `rng.int(0, 3)`), moves the chosen bid target by that offset, clamped to `0..cards`, then picks the nearest legal bid (ties to the lower bid; the dealer's forbidden bid is never chosen); it reads only the seat `rng`. It is registered for data generation and composites (`tree-bid-v3-explore+<P>`) and never seated in a game. |
| FR-1802 | Must | **Dataset round 4.** Given the generator, when the four runs `q4-3p`, `q4-4p`, `q4-5p`, `q4-6p` are run (62,500 games each, `argentina-fidepo`, `--shard-size 5000 --record bids`, every seat `tree-bid-v3-explore+<P>`), then each run validates (`pnpm generate-data validate`) and a rerun with the same arguments produces byte-identical shards. |
| FR-1803 | Must | **Features.** Given a `BidInput` and a candidate bid, when the new feature function (feature-set version 3) is computed in TypeScript and in Python, then both return the same 49 numbers (the 38 non-candidate v2 features, the 5 candidate-dependent v2 features, and the six features of §7.2) within 1e-9 on `tests/fixtures/bid-q4-features.json` (at least 200 real situations, covering every player count 3–6, no-trump hands, and the dealer's position). A model whose stored `features_version` differs from the code's is refused at load. |
| FR-1804 | Must | **Training.** Given the extracted rows, when `q4-train` runs, then it splits by `fnv1a32(game_id) % 100` into train 80 % / validation 10 % / test 10 % (per spec 15), fits two heads on the same rows, and selects the hyper-parameters of both heads jointly: head T (`HistGradientBoostingRegressor`, squared error, target `hand_tricks_won`) and head M (`HistGradientBoostingClassifier`, binary log loss, target `hand_tricks_won == bid`). Grid per head: `max_iter` ∈ {400, 800}, `max_leaf_nodes` ∈ {31, 63, 127}, `learning_rate` ∈ {0.05, 0.08}, `min_samples_leaf` = 200, `early_stopping=False` (as the v2/v3 recipe in `q_model.py`; `max_iter` is a grid axis chosen on the game-level validation split, never scikit-learn's internal random validation split). Selection searches the joint grid (every head-T cell × every head-M cell), keeps only pairs whose exported `q4-model.json` is at most 2,000,000 bytes, and picks the pair with the lowest sum of the head-T validation MSE and the head-M validation log loss (ties: the smaller file). When no pair fits, the command exits 1 and writes `train-failed.txt`. Given the same input rows, seed, pinned environment (`scikit-learn~=1.7.0` as in `ml/bid-model/pyproject.toml`) and `OMP_NUM_THREADS=1`, two runs produce byte-identical `q4-model.json`. |
| FR-1805 | Must | **Offline gate.** Given the test split, when `q4-train` reports, then it prints (a) the test mean squared error of the predicted points `T + 10 × M` against the realized hand points for the rows of the played bid, (b) the same number for the `tree-bid-v3` model on the same rows, (c) the head-M log loss and the per-decile calibration table (predicted vs observed made rate). The command exits 1 and writes no `q4-model.json` when (a) is not strictly lower than (b). |
| FR-1806 | Must | **Export.** Given a trained pair, when `q4-export` runs, then it writes one JSON model (both heads, `features_version`, `play_policy` = `<P>`, `trained_on` run ids) and a fixture of 200 rows with scikit-learn's predictions for both heads, reloads the file and checks 10,000 rows of the test split (read from `--features`) against scikit-learn within 1e-9 (head T on its prediction, head M on its raw log-odds score, not `predict_proba`); a mismatch deletes both outputs and exits 1. |
| FR-1807 | Must | **Strategy.** Given a `PlayerView` of a bidding decision with a `french-52` deck, when `tree-bid-v4` chooses, then for every legal bid `b` it computes `score(b) = T(x, b) + 10 × clamp(M(x, b), 0, 1)` (where `x` is the feature vector with the candidate-dependent features set for `b`), and returns the legal bid with the highest score, ties to the lower bid; the dealer's forbidden bid is never a candidate; it reads no `rng`; it throws `UnsupportedDeckError` on any non-`french-52` card, and throws `BidQ4ModelError` (a distinct error) at load when the model has a missing field or a wrong `features_version`. |
| FR-1808 | Must | **Gate.** Given `pnpm eval-bids-q --baseline tree-bid-v3+<P> --candidate tree-bid-v4+<P> --games 2000` (mixed tables: seats alternate between candidate and baseline, parity flipping every game, same seeded deals), when run for 3, 4, 5 and 6 players of `argentina-fidepo`, then for every player count the lower end of the 95 % interval (mean ± 1.96·sd/√g) of the per-game paired difference is greater than 0 and the made-bid difference is ≥ 0 (point estimate, as in spec 17 FR-1751). The per-game paired difference of a game is the mean points per seat of the candidate seats minus the mean points per seat of the baseline seats in that game (made-bid likewise); `g` is the number of games and `sd` the sample standard deviation of that difference. `--players` defaults to all four counts. When the candidate's model `play_policy` differs from the `<P>` in the candidate's composite name, the command prints a `play-policy mismatch` line and the gate line is `not met`. The command prints a final `gate: met` or `gate: not met (… failing: 3p, …)` line and `not evaluated (partial run)` when not all four counts ran. |
| FR-1809 | Should | **Attribution.** Given the same data and split, when `q4-train --report-variants` runs, then it prints the test MSE of three variants so a gain has a named cause: A = the v3 recipe (one regression head on points, v2 features) retrained on the new data, B = A with the new features, C = the two-head model with the new features (the candidate). |
| FR-1810 | Must | **Registry and seating.** Given the gate is met, when the registry and `GameService.createGame` are updated, then `STRATEGY_NAMES` includes `tree-bid-v4`, the model is bundled, `argentina-fidepo` AI seats are `tree-bid-v4+<P>`, other presets stay `random`, and stored games keep their strategy names. Given the gate is not met, then no seating changes and `tree-bid-v4` may be registered; the evidence is kept per BR-1806. |
| FR-1811 | Should | **Eval pair.** Given `eval-bids-q` without `--baseline` and `--candidate`, then it behaves as before (spec 15 / §7.3), so existing documentation commands keep working. |

## 5. Business Rules

| ID | Rule | Rationale / exceptions |
|---|---|---|
| BR-1801 | The model is trained for one named play policy `<P>` and stores it in `play_policy`. It is seated only as `tree-bid-v4+<P>`, and the gate evaluates exactly that composite against `tree-bid-v3+<P>`. | A Q model learns the play style in its data (`docs/bid-model.md` §8.1: `tree-bid-v2+plan-play-v1` failed the card-play gate). No exception. |
| BR-1802 | `tree-bid-v1`, `tree-bid-v2`, `tree-bid-v3`, their JSON files and the stored-game strategy names never change behavior. A behavior change is a new name. | Stored games name the strategy that played them (per spec 15 and 17). |
| BR-1803 | Features use only what the seat sees when it bids: own hand, trump card, seat position, bids already made, candidate bid. The extractor never reads `hidden_*` columns. | No oracle leakage (per spec 15). |
| BR-1804 | Games are split, never rows, and the split is a pure function of `game_id`. | Rows of one game are strongly correlated; row splits overstate quality. |
| BR-1805 | `tree-bid-v4` assumes `bonus-plus-tricks` scoring with bonus 10, as `tree-bid-v2/v3` do, and is seated only for `argentina-fidepo`. | The two-head form is what makes this explicit: scoring enters only through the constant 10 in FR-1807. Other presets stay `random`. |
| BR-1806 | The gate decides seating. A failing gate means no seating change; the evidence file is kept in `specs/18-bid-model-v4-plan-artifacts/evaluation/`. | Per spec 17 FR-1752: seating is a release procedure gated by the evaluation. |
| BR-1807 | `package.json` runtime `dependencies` do not change. The model is a JSON tree ensemble walked by plain TypeScript. | Bundle and supply-chain surface (per spec 15). |

## 6. Non-Functional Requirements

| ID | Requirement |
|---|---|
| NFR-1801 | Bid decision time of `tree-bid-v4` (all legal bids scored) has p95 ≤ 5 ms at 6 players on the hand size with the most legal bids, measured by `pnpm bench-moves` (or an equivalent run of 10,000 decisions) and reported next to the `tree-bid-v3` figure from the same run (about 1.1 ms p95 in `docs/bid-model.md`). |
| NFR-1802 | The exported model file is ≤ 2,000,000 bytes; the sum of all bundled model files in `src/players/models/` is ≤ 5,000,000 bytes. |
| NFR-1803 | Training: `q4-extract` + `q4-train` complete in ≤ 4 h and ≤ 32 GB resident memory on the development machine, recorded in the evidence, not gated by a test. |
| NFR-1804 | Determinism: same seed prefix, same strategy names → identical `eval-bids-q` output except timing; same rows, seed, pinned environment and `OMP_NUM_THREADS=1` → identical `q4-model.json`. |
| NFR-1805 | The whole TypeScript test suite and lint/type-check pass; `pnpm simulate --players 5 --games 1000 --strategy tree-bid-v4+<P>` completes without `UnsupportedDeckError` or an invalid-move error. |

## 7. Data & Interfaces

### 7.1 Model file (`src/players/models/bid-q-v4.json`)

```ts
interface BidQ4Model {
  schema: 'bid-q4';
  features_version: number;            // feature-set version 3
  play_policy: string;                 // <P>
  trained_on: string[];                // run ids
  heads: { tricks: TreeEnsemble; made: TreeEnsemble };  // made = raw score before sigmoid
  feature_names: string[];             // 49, in vector order
}
```

`TreeEnsemble` is the same node layout as `bid-q-model.ts` (thresholds compared as `Math.fround(x) <= threshold`, leaves hold the shrunken value). Head M stores the log-odds sum; the strategy applies the logistic function. `parseBidQ4Model` validates every field and throws otherwise.

### 7.2 New features (appended to the 43 of v2)

`B` = bids already made, `n` players, `D` cards dealt, `trump_suit` as in spec 15 §7.5 (none when there is no trump).

| # | Feature | Definition |
|---|---|---|
| 44 | `trump_run` | length of the longest run of consecutive ranks (2..10, J, Q, K, A in order) held within the trump suit; 0 with no trump or no trump held |
| 45 | `top_trump_run` | number of trumps held in an unbroken sequence starting at the ace and going down (A, K, Q → 3); 0 if the ace is not held |
| 46 | `n_ak_suits` | number of off-suits in which the hand holds both the ace and the king |
| 47 | `n_low_cards` | number of cards of rank 2..6 in the hand |
| 48 | `bid_spread_before` | population standard deviation of `B`; 0 when `|B| < 2` |
| 49 | `last_bid_before` | the bid of the seat immediately before this one; 0 for the first bidder |

### 7.3 Commands

```sh
cd ml/bid-model
uv run bid-model q4-extract --run-id q4-3p … --out ../../.data/features/q4
uv run bid-model q4-train   --features ../../.data/features/q4 --out ../../.data/models/q4 --run-id q4-3p … [--report-variants]
uv run bid-model q4-export  --model ../../.data/models/q4/q4-model.json \
  --out ../../src/players/models/bid-q-v4.json --fixture ../../tests/fixtures/bid-q4-predictions.json
pnpm eval-bids-q --baseline <name> --candidate <name> [--players 3..6] [--games g] [--seed-prefix p]
```

`eval-bids-q` with `--baseline`/`--candidate` takes composite or plain names validated by `getStrategy`; a bad name prints `eval-bids-q: unknown strategy <name>` to stderr and exits 1 before any game is played.

## 8. Verification Criteria

- VC-1801 (FR-1801): with an injected rng whose `int(0, 99)` returns 99 (no exploration), the wrapped strategy returns exactly what `tree-bid-v3` returns on 200 fixture decisions; with `EXPLORE_PERCENT` forced to 100 and offsets forced to +2, the chosen bid is the legal bid nearest `min(best+2, cards)` and never the dealer's forbidden bid.
- VC-1802 (FR-1801): `getStrategy('tree-bid-v3-explore+plan-play-v1')` parses and plays 20 full seeded games without an invalid move; `PLAY_POLICY_NAMES` and `STRATEGY_NAMES` assertions in `tests/unit/players/registry.test.ts` are updated and pass.
- VC-1803 (FR-1802): after the four runs, `pnpm generate-data validate --run-id q4-<n>p` exits 0 for each; rerunning one run into a new directory gives shards with identical SHA-256; made-bid rate of the dataset is between 30 % and 80 %.
- VC-1804 (FR-1803): the TypeScript and Python tests both read `tests/fixtures/bid-q4-features.json` and agree on all 49 values to 1e-9 for every row; a deliberately wrong definition of `top_trump_run` in one language makes the shared test fail.
- VC-1805 (FR-1803): `n_ak_suits` on a hand with A♠ K♠ A♥ K♥ Q♥ and trump ♦ is 2; `top_trump_run` for trump hand {A, K, J} is 2, for {K, Q, J} is 0; `bid_spread_before` is 0 for a first bidder; `last_bid_before` is 0 for a first bidder and the previous seat's bid otherwise; on a no-trump hand `trump_run` and `top_trump_run` are 0.
- VC-1806 (FR-1803): loading a model whose `features_version` is not the current one throws at load; loading a model JSON with `heads.made` missing throws at load.
- VC-1807 (FR-1804): two runs of `q4-train` on the same features and seed write byte-identical `q4-model.json` (`OMP_NUM_THREADS=1`); with the cap lowered so only some pairs fit, the selected pair is the lowest-score pair among those that fit, and when none fits the command exits 1 with `train-failed.txt` and no model file.
- VC-1808 (FR-1804, BR-1804): changing one game's rows never moves another game's rows between splits; the split of a fixed list of 1,000 game ids equals a fixture computed with `fnv1a32(id) % 100`.
- VC-1809 (FR-1805): on the real test split the printed MSE of v4 is strictly lower than v3's on the same rows (Must); a synthetic run where the candidate is replaced by the v3 predictions exits 1 and writes no `q4-model.json`.
- VC-1810 (FR-1805): the calibration table has ten rows (deciles of predicted made-probability) with predicted mean, observed rate and row count; the absolute gap in every decile with ≥ 1,000 rows is reported (target ≤ 0.02, Should, not a gate).
- VC-1811 (FR-1806): export of the real model writes a model and a fixture; reload reproduces 10,000 scikit-learn predictions within 1e-9 for both heads; corrupting one threshold before the check deletes both outputs and exits 1.
- VC-1812 (FR-1807): on a fixture of 200 decisions the strategy's choice equals the bid chosen by a Python reference implementation; the dealer's forbidden bid is never returned; with two bids of equal score the lower is returned; two calls with different `rng` seeds return the same bid and the `rng` is never read.
- VC-1813 (FR-1807): a view with one `spanish-40` card throws `UnsupportedDeckError`; a no-trump 17-card hand with 3 players returns a legal bid without error.
- VC-1814 (FR-1808): `pnpm eval-bids-q --baseline tree-bid-v3+<P> --candidate tree-bid-v4+<P> --games 2000` for 3–6 players prints, per count, both made-bid rates, the points difference with its 95 % interval, and the final gate line; with a candidate equal to the baseline the interval contains 0 and the gate line is `not met`; with `--players 4` only, the gate line is `not evaluated (partial run)`.
- VC-1815 (FR-1808, NFR-1804): two runs with the same seed prefix produce identical output apart from timing.
- VC-1816 (FR-1809): `--report-variants` prints three MSE numbers labelled A, B, C on the same test rows, and C equals the number in the FR-1805 report.
- VC-1817 (FR-1810): after the gate is met, `GameService.createGame` for `argentina-fidepo` seats `tree-bid-v4+<P>` on every AI seat, for `spain-ludoteka` seats `random`, and a stored game with strategy `tree-bid-v3+plan-play-v1` is replayed with that strategy unchanged (the tests of `tests/unit/service/seat-strategy.test.ts` are updated and pass); when the gate is not met, the seating test still expects `tree-bid-v3+plan-play-v1`.
- VC-1818 (BR-1801): the model JSON contains `play_policy`; `eval-bids-q` run with a candidate whose play policy differs from the model's `play_policy` prints a warning line `play-policy mismatch` and the gate line says `not met`.
- VC-1819 (BR-1802): the model files and fixtures of v1–v3 are byte-identical to `main` (a test hashes them), and `tree-bid-v3+plan-play-v1` plays move-for-move as before on 20 seeded games.
- VC-1820 (BR-1803): the extractor run on a dataset whose `hidden_*` columns are replaced with garbage produces identical feature files.
- VC-1821 (BR-1805, BR-1807): a test asserts `package.json` `dependencies` are unchanged and that the strategy's scoring constant is the bonus 10.
- VC-1822 (NFR-1801, NFR-1802, NFR-1805): a benchmark run of 10,000 six-player bidding decisions reports p95 ≤ 5 ms; `ls -l` of the model ≤ 2,000,000 bytes and the model directory total ≤ 5,000,000 bytes; the 1,000-game simulate completes.

- VC-1823 (FR-1811, BR-1806, whole spec): `pnpm eval-bids-q` with no `--baseline`/`--candidate` prints the same output for a fixed seed as before this spec; the full chain (generate q4 data → `q4-extract` → `q4-train` → `q4-export` → `eval-bids-q` gate) is run once and its result recorded in `specs/18-bid-model-v4-plan-artifacts/evaluation/`; when `q4-train` exits 1 (FR-1805) or the gate is `not met`, the work ends with no seating change and the evidence kept.

## 9. Open Questions

None. (OQ-1801, resolved: the offline gate is "strictly lower test MSE", as FR-1805 states; the paired evaluation FR-1808 decides seating.)

## 10. Assumptions

- A-1801: Spec 19 was cancelled (its gate was not met), so `<P>` is `plan-play-v1`, the play policy seated today. The choice is fixed before FR-1802 and not revisited mid-run (BR-1801).
- A-1802: The mixed-table evaluation of `eval-bids-q` (seats alternate between the two strategies) is a valid proxy for play against humans only in the weak sense of spec 17 ("evidence, not proof").
- A-1803: Under `bonus-plus-tricks` (per spec 3) a hand scores `tricks + 10` when the bid is made and `tricks` otherwise, so `E[points | bid] = E[tricks | bid] + 10 × P(made | bid)` is exact for `argentina-fidepo`.
- A-1804: 250,000 games with `<P>` take roughly as long as round 3 (every card is chosen by rollouts); the data run is allowed to take hours and can be resumed (per spec 12).
