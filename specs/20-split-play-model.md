# Spec 20 — Split card-play model: one trained per-card value model for trump hands, one for no-trump hands (`split-play-v1`)

Status: READY (review-spec, 4 passes; ledger `20-split-play-model.review.md`) · Builds on: `specs/17-card-play-model-frozen.md` (play policies, `PlayKnowledge`, composite `<bid>+<play>`, `eval-plays`), `specs/15-bid-model-frozen.md` (generator, Python pipeline, JSON export, parity fixture), `specs/14-default-ruleset-update.md` (no-trump max hands), `docs/bid-model.md` §8–§9 (Q-model recipe, "not seated" outcome), `specs/19-card-play-v2-plan-artifacts/CONTEXT.md` (`plan-play-v2`: registered, gate not met).

Requirement ids use the 20xx range. Requirements imported from spec 17 are cited as `spec17 FR-17xx` and are not renumbered.

## 1. Purpose

AI seats of the default game (`argentina-fidepo`) choose cards with `plan-play-v1`, a rollout search that costs about 0.5 to 1 ms per decision and has no learned component. The default ruleset has two kinds of hands: hands with a trump suit and the three maximum-size hands without trump. They are played differently (without trump the led suit alone decides a trick and a void seat can never win), yet one fixed policy serves both. This spec adds a learned card-play policy, `split-play-v1`, made of two per-card value models: one trained only on hands with trump and one trained only on hands without. For a decision it scores each legal card with the model of the current hand's regime (predicted final hand points of the seat if it plays that card) and plays the best. Training data comes from self-play with `tree-bid-v3+plan-play-v1` plus random card exploration. The policy is accepted only if a paired evaluation shows it beats `plan-play-v1`; otherwise it stays registered but unseated, as `tree-bid-v4` and `plan-play-v2` did. Success is therefore one of two outcomes: a seated policy, or a documented negative result with a repeatable pipeline. A third model trained on both regimes (`single-play-v1`) is built only as evidence for or against the split; its result never changes seating. Players of the default game benefit from a stronger opponent; developers get a repeatable card-play training pipeline.

## 2. Scope

**In**
- A play policy `plan-play-v1-explore` (data generator only) and a recording mode that keeps card decisions.
- A card-play feature set implemented identically in TypeScript and Python.
- A Python pipeline (extract, train, export) that produces the two regime models and a single-model ablation model.
- Play policies `split-play-v1` (the product, built by `createSplitPlayPolicy(models)` like `createQBidStrategy`) and `single-play-v1` (ablation, report-only), registered and composable as `<bid>+<play>`.
- `pnpm eval-plays` support for the new policies, a per-regime breakdown, and the seating gate.
- Seating `tree-bid-v3+split-play-v1` for `argentina-fidepo` only if the gate is met.
- Documentation in `docs/card-play-model.md`.

**Out**
- Any change to `plan-play-v1`, `plan-play-v2`, `to-bid-v1`, `tree-bid-*` behavior (released names never change).
- Retraining a bid model on `split-play-v1` data (a possible follow-up if the policy is seated).
- Other presets (`spain-ludoteka`, `gamerules`, `mexico-bazas` stay `random`), non-`french-52` decks, neural networks, rollout or search inside `split-play-v1`.
- Learning from play against humans; any UI change.
- Tuning iterations after a failed gate (a different feature set, grid or data is a new spec, `split-play-v2`).
- Inferring opponent hands beyond the existing tracker (`unseen`, `voids`).

## 3. Actors

| Actor | Description | Permissions |
|---|---|---|
| Developer / operator | Runs data generation, training, export, evaluation and the seating release | Runs `pnpm generate-data`, `uv run bid-model play-*`, `pnpm eval-plays`; edits the seating line in a release commit |
| AI seat | A seat whose strategy is `…+split-play-v1` | Reads its `PlayerView` and `PlayKnowledge` only; never reads another seat's hidden cards |
| Human player | Plays `argentina-fidepo` against AI seats | Indirect beneficiary; no new controls |

## 4. Functional requirements

### 4.1 Data generation

- **FR-2000 (M)** Given `PLAY_POLICY_NAMES`, when read, then it is `['to-bid-v1','plan-play-v1','plan-play-v2','plan-play-v1-explore','split-play-v1','single-play-v1']`, and `getStrategy('tree-bid-v3+plan-play-v1-explore')` resolves like any composite.
- **FR-2001 (M)** Given a play decision with ≥ 2 legal moves under `plan-play-v1-explore`, when it runs, then it draws one `rng.int(0,99)`; if the value is < `EXPLORE_PLAY_PERCENT` (= 10) it draws one `rng.int(0, L-1)` and returns that legal move, otherwise it returns exactly what `plan-play-v1` returns for the same inputs (that policy's own `rng` reads follow). With one legal move it returns it and reads no `rng`. Bid decisions are not its concern (the composite sends them to the bid part).
- **FR-2002 (M)** Given `pnpm generate-data run … --record plays`, when games finish, then `decisions` rows contain exactly the play decisions (`decision_type = 'play'`), with every column of `DecisionRowSchema` in `scripts/datagen/schema.ts` except `hidden_hands` and `hidden_stock_left`, all outcome label columns filled; `--record` accepts `all|bids|plays`, any other value prints `generate-data: --record must be all, bids or plays` to stderr, exits 1 and writes nothing; `manifest.params.record` records the mode and resuming with a different mode is refused; `validate` prints `record: <mode>`; `GENERATOR_VERSION` increases by 1 and manifests of earlier versions are refused. Rationale for a new mode instead of filtering `--record all`: a play-only run avoids writing the oracle columns and the bid rows for tens of millions of rows.
- **FR-2003 (M)** Given the recipe in §7.4 (strategy `tree-bid-v3+plan-play-v1-explore` on every seat, `argentina-fidepo`, 3/4/5/6 players, 10,000 games each, `--record plays`), when `pnpm generate-data validate` runs on each run, then it passes and the made-bid rate it prints for each run is within 30–70 %.

### 4.2 Features and models

- **FR-2010 (M)** Given a `PlayInput` (`n_players, cards_dealt, dealer, seat, trump_suit (or null), your_hand, bids_so_far, tricks_won_so_far, current_trick, cards_played_this_hand, trick_number`, `legal_cards`) and one candidate card, when features are computed in TypeScript and in Python, then the vectors are equal within 1e-9 for ≥ 10,000 fixture rows covering every player count and both regimes; the vector has the groups of §7.1 and `FEATURES_VERSION` identifies it.
- **FR-2011 (M)** Given two states that differ only in cards the deciding seat cannot see (other seats' hands, the stock), when features are computed, then the vectors are identical.
- **FR-2020 (M)** Given `play-extract` on the `--record plays` runs, when it runs, then it writes one row per play decision (features of the chosen card plus state features, label `y = hand_points`), assigns every row to train/validation/test (80/10/10) by `fnv1a32(game_id) % 100` so a game is entirely in one split, labels each row `regime = no_trump` iff `trump_card` is null and `trump` otherwise, keeps every no-trump row and a deterministic 1-in-4 sample of trump rows chosen by `fnv1a32("<game_id>|<hand_index>|<step>") % 4 == 0`, and drops rows with exactly one legal move (`len(legal_move_ids) == 1`), because no choice is made there. The 1-in-4 trump sample bounds training time and file volume (trump rows are about 85 % of all rows); no-trump rows are scarce (3 hands per game), so none are dropped.
- **FR-2021 (M)** Given extracted data, when `play-train` runs, then it trains three scikit-learn `HistGradientBoostingRegressor` models (squared error, `random_state` fixed) on `y`: `trump` on trump rows only, `notrump` on no-trump rows only, `single` on both (the regime is an input feature). Per model it searches `max_iter ∈ {200, 400}` × `max_leaf_nodes ∈ {15, 31}` with `learning_rate = 0.08` and `min_samples_leaf = 200` (the tree-bid-v2 cell, `docs/bid-model.md` §7.1), picks the lowest validation MSE whose exported JSON fits FR-2022's size limit, and prints per-model test MSE and the test MSE of a state-only baseline: the same estimator and the same grid cell as the selected model, trained on the State group of §7.1 only (no Hand-group or Candidate-group feature; the `single` baseline keeps `no_trump`). `early_stopping=False`, so the iteration count comes only from the grid; ties between grid cells go to the smaller JSON file.
- **FR-2022 (M)** Given trained models, when `play-export` runs, then it writes `src/players/models/play-trump-v1.json`, `play-notrump-v1.json`, `play-single-v1.json` (each ≤ 1,500,000 bytes, in the tree JSON layout of `src/players/models/bid-q-model.ts`: `base_score` plus the leaf `value` of every tree, a node goes left when `Math.fround(x[feature]) <= threshold`, with `features_version` and `feature_names`), the model prediction fixture and the feature parity fixture `tests/fixtures/play-features.json` (≥ 10,000 rows, every player count and both regimes, §7.3); with `--smoke` the fixture row-count and player-count coverage requirements and the MSE refusal are skipped (the parity self-check still runs on the rows available); otherwise it refuses (non-zero exit, nothing written) when a model's test MSE is not strictly below its state-only baseline's, or when its self-check of 10,000 rows differs from scikit-learn by more than 1e-9.

### 4.3 Policy

- **FR-2030 (M)** Given `split-play-v1`, a decision with ≥ 2 legal moves, non-null history and `knowledge.trumpSuit === null`, when it chooses, then it scores every legal card with `play-notrump-v1` and returns the highest prediction (ties to the first legal move); with `trumpSuit` non-null it uses `play-trump-v1`.
- **FR-2031 (M)** Given a decision with exactly one legal move, when `split-play-v1` or `single-play-v1` chooses, then it returns that move without evaluating a model.
- **FR-2032 (M)** Given `knowledge.playedTricks === null`, when `split-play-v1` chooses, then it returns what `to-bid-v1` returns and does not throw (the same fallback `plan-play-v1` has, `specs/17-card-play-model-frozen.md` "What it does").
- **FR-2033 (M)** Given the same view, moves and knowledge, when `split-play-v1` chooses twice, then the result is identical and `rng` is never read.
- **FR-2034 (M)** Given a deck other than `french-52`, when `split-play-v1` or `single-play-v1` is asked to choose a card with ≥ 2 legal moves, then it throws `UnsupportedDeckError`; a model with a missing field or wrong `features_version` throws at load.
- **FR-2035 (M)** Given `single-play-v1`, when it chooses, then it follows FR-2030 using `play-single-v1` for both regimes.

### 4.4 Evaluation and seating

- **FR-2040 (M)** Given `pnpm eval-plays --preset argentina-fidepo --bid tree-bid-v3 --baseline plan-play-v1 --candidate split-play-v1`, when it runs, then for each player count it prints the lines `eval-plays` prints today (`scripts/eval-plays.ts`: made-bid rate, points/seat/game, paired differences with 95 % CI, decision ms p50/p95) and, additionally, a `trump hands` line and a `no-trump hands` line with the paired difference of points per seat per hand (mean ± 1.96·sd/√g over games) for each regime; output is deterministic except the timing columns; existing outputs for other candidates are unchanged.
- **FR-2041 (M)** Given the same command with 1,000 games per player count and seed prefix `eval-plays`, when it finishes, then it prints `gate: met` if for every count 3, 4, 5, 6 the points-difference CI lower end is > 0 and the made-bid difference is ≥ 0, else `gate: not met (FR-2041; failing: <counts>)`.
- **FR-2042 (S)** Given `--baseline single-play-v1 --candidate split-play-v1` on 1,000 games per count, when it runs, then it prints the paired differences (report-only, no gate line), giving the evidence for or against the split.
- **FR-2043 (M)** Given `GameService.createGame` for `argentina-fidepo`, when the gate printed `met` and NFR-2001 holds in that run, then in the release commit AI seats are `tree-bid-v3+split-play-v1`; when it printed `not met` or NFR-2001 failed, then the seated strategy remains `tree-bid-v3+plan-play-v1`; other presets stay `random`; stored games keep their strategy names.
- **FR-2044 (M)** Given a finished evaluation (met or not), when the work is declared done, then `specs/20-split-play-model-plan-artifacts/evaluation/` holds `gate.txt` (the FR-2041 output, including the 6-player decision-time line), `single-vs-split.txt` (FR-2042), and `cost.md` (data, training, evaluation wall time), and `docs/card-play-model.md` has a section stating the numbers and the outcome.

## 5. Business rules

- **BR-2001** A released name never changes behavior: `split-play-v1`, `single-play-v1`, `plan-play-v1-explore` and the three model files are frozen once released; any change creates `…-v2`. Rationale: stored games keep strategy names (spec17 BR-1701).
- **BR-2002** The regime is decided only by `knowledge.trumpSuit === null` at play time, and by `trump_card` being null in the recorded row at training time (the two are equivalent: `trumpCard` is null iff `trumpSuit` is null, spec 14 FR-1441). Rationale: the engine already marks the no-trump hands; the policy must not branch on preset id or hand size.
- **BR-2003** Features and runtime use only information in the `PlayerView`, `PlayKnowledge` and tracker outputs (public cards, own hand, bids, voids); never `hidden_*` columns or other seats' hands. The generator may record hidden columns in `--record all` but `--record plays` omits them. Rationale: fairness and parity of training and play.
- **BR-2004** The training label is the seat's final `hand_points` for that hand as scored by the game's scoring engine, not a recomputation. Rationale: it is the gate metric.
- **BR-2005** Training data is `argentina-fidepo` self-play only; exploration applies to play decisions only, and `plan-play-v1-explore` is never seated or used in stored games.
- **BR-2006** Seating is a release decision gated by FR-2041, never a runtime check (spec17 FR-1752). A failed gate leaves the policies registered, documented and unseated.
- **BR-2007** Existing policies' goldens and registry assertions stay untouched except for appending the three new policy names.

## 6. Non-functional requirements

- **NFR-2001** `split-play-v1` decision time at 6 players, measured by the FR-2041 run: p95 ≤ 2 ms (baseline `plan-play-v1` ≤ 10 ms, spec 17). It is not part of the `gate:` line; FR-2043 makes it a condition of seating.
- **NFR-2002** Each of the three play model files ≤ 1,500,000 bytes. This spec supersedes the spec 18 total cap for bundled models (5,000,000 bytes): the new total cap is 10,000,000 bytes (≈ 3.9 MB used by bid models + ≤ 4.5 MB new), the per-file cap of 2,000,000 bytes still applies.
- **NFR-2003** `package.json` dependencies unchanged; Python dependencies unchanged in `ml/bid-model/pyproject.toml` (scikit-learn already present).
- **NFR-2004** Data generation + extraction + training for §7.4 completes in ≤ 24 h wall time on the operator's machine (spec 17's `eval-plays` took ≤ 4 h and rollout play is ~5× slower than `tree-bid-v1`, so data generation is the dominant cost), recorded in `evaluation/cost.md`.
- **NFR-2005** Reproducibility: on the same machine with a fixed thread count and `random_state`, re-running extract and train on a small recipe (3 players, 20 games) produces byte-identical extract output and model JSON; `eval-plays` stdout is deterministic except timing columns.

## 7. Data & interfaces

### 7.1 Feature groups (`play FEATURES_VERSION = 1`; exact names live in the model JSON `feature_names`)

- **State** (identical for every candidate of a decision): `n_players`, `cards_dealt`, `trick_number`, tricks left, position in the trick, is-leader, seats still to play after this one, own `bid`, `tricks_won`, `need = bid − tricks_won`, sum of other seats' positive needs, count of other seats already over their bid, `no_trump` (0/1).
- **Hand:** cards in hand, trumps in hand, cards in hand of the led suit (when leading: of the candidate's suit, see below), number of master cards in hand.
- **Candidate card:** rank value (2…14), is trump, is led suit, is off-suit, beats the card currently winning the trick (1 when leading), is master (no unseen card can beat it), unseen cards of its suit that rank higher, unseen trumps, is the lowest / highest legal card, number of legal cards, number of seats yet to play known void in the led suit. (These last three are state-level but belong to the candidate group because they use the legal-move list or the led suit; the state-only baseline excludes them.)

A *master* card is one that no card outside the seat's hand and the played cards could beat, using the strength order of spec 15 §7.2 (trump over led suit over other suits). When the seat leads the trick, no suit has been led: the candidate's own suit is treated as the led suit, "cards in hand of the led suit" counts the hand's cards of the candidate's suit, and is-off-suit means the candidate is neither of the trump suit nor of the led suit as just defined.

### 7.2 Registry (additions)

`PLAY_POLICY_NAMES` as in FR-2000; `getPlayPolicy` returns them; composites `<bid>+<play>` unchanged. `STRATEGY_NAMES` unchanged.

### 7.3 Python CLI (in `ml/bid-model`)

```
uv run bid-model play-extract --run-id <id>… --out <dir>
uv run bid-model play-train   --features <dir> --out <dir> --run-id <id>…
uv run bid-model play-export  --model <dir> --out-dir src/players/models \
  --fixture tests/fixtures/play-split-predictions.json --features-fixture tests/fixtures/play-features.json
```

`play-export` writes both fixtures from the same sampled decisions; the TypeScript tests recompute features and predictions from them.

### 7.4 Data recipe

```
for n in 3 4 5 6; do   # S = n copies of tree-bid-v3+plan-play-v1-explore, comma separated
  pnpm generate-data run --run-id play1-${n}p --players $n --games 10000 --shard-size 1000 \
    --record plays --strategies $S
done
```

Expected scale: tens of millions of play rows; after extraction and the single-legal-move drop, ≥ 1,000,000 kept rows for each regime in total across the four runs.

## 8. Verification criteria

- VC-2000: read `PLAY_POLICY_NAMES` → equals the list in FR-2000; `getStrategy('tree-bid-v3+nope')` throws `UnknownStrategyError`.
- VC-2001: 10,000 explore decisions with L ≥ 2 and a seeded rng → with a stub rng returning 0 then k the explore policy draws exactly those two values and returns the k-th legal move; with a stub returning 99 it draws one value and returns what `plan-play-v1` returns for an identical copy of the rng state taken after that draw; over 10,000 draws on decisions with L ≥ 3 the fraction of choices that differ from `plan-play-v1`'s (copy of the rng state taken before the explore draw) is between 5 % and 10 %; with L = 1 the rng position is unchanged afterwards.
- VC-2002: `generate-data run … --record plays` on 2 games → every row has `decision_type = 'play'`, no `hidden_*` key, labels non-null; `--record nope` → stderr message, exit 1, no files; resume with `--record all` on that run → refused.
- VC-2003: `generate-data validate` on each run of §7.4 → passes; made-bid rate in 30–70 %.
- VC-2004: feature fixture of ≥ 10,000 rows → TS and Python vectors equal within 1e-9 for every row; includes empty `current_trick` (lead), a void follower, a no-trump hand and a 6-player hand.
- VC-2005: two `PlayInput`s that differ only in an opponent's hand or the stock → identical vectors (TS test).
- VC-2006: `play-extract` on a small synthetic run → all rows of one `game_id` in one split; every no-trump row with ≥ 2 legal moves is kept; trump rows with ≥ 2 legal moves are kept exactly where the hash rule says; no row with `len(legal_move_ids) == 1` is present (including a forced follow with `cards_dealt` > 1); split sizes within 2 pp of 80/10/10 on the full data.
- VC-2007: `play-train` on the full data → prints three test MSEs and three state-only baselines; models are reproducible with a fixed trainer seed (re-run gives identical JSON).
- VC-2008: `play-export` with a model whose MSE is made equal to its baseline (test hook) → exits non-zero, no JSON written; with a corrupted tree → self-check fails, non-zero exit.
- VC-2009: shipped JSON files → each size ≤ limits of NFR-2002; each loads and exposes `features_version` and `feature_names` matching the TS feature module.
- VC-2010: a no-trump hand state and a trump hand state with ≥ 2 legal moves → `split-play-v1` returns the argmax of the no-trump / trump model respectively (checked against the parity fixture), always a legal move, ties to the first.
- VC-2011: one legal move → returned, model evaluation counter stays 0; `playedTricks: null` → equals `to-bid-v1`'s choice, no throw.
- VC-2012: same input twice → same output, rng position unchanged.
- VC-2013: a `spanish-40` decision with ≥ 2 legal moves → `UnsupportedDeckError`; a model JSON missing `feature_names` or with a wrong `features_version` → load throws.
- VC-2014: `single-play-v1` on a trump and a no-trump state → equals the argmax of `play-single-v1` (fixture).
- VC-2015: `pnpm eval-plays … --candidate split-play-v1` with `--games 20` run twice → stdout identical except timing columns; includes `trump hands` and `no-trump hands` lines; the same command with `--candidate plan-play-v2` prints the same lines as before this spec.
- VC-2016: full gate run (1,000 games per count) → prints exactly one `gate:` line per FR-2041; on a synthetic run where the candidate equals the baseline, the gate line is `not met` (CI lower end ≤ 0).
- VC-2017: `--baseline single-play-v1 --candidate split-play-v1` → prints paired differences and no `gate:` line.
- VC-2018: after the gate, `seat-strategy.test.ts` pins `tree-bid-v3+split-play-v1` if `evaluation/gate.txt` has `gate: met` and its 6-player p95 is ≤ 2 ms, and `tree-bid-v3+plan-play-v1` in every other case; `spain-ludoteka` seats stay `random`; a game stored before the change keeps its strategy names.
- VC-2019: `evaluation/` contains `gate.txt`, `single-vs-split.txt` and `cost.md`; `docs/card-play-model.md` lists the numbers and the outcome.
- VC-2020 (NFRs): the FR-2041 run's 6-player p95 decision time ≤ 2 ms; model sizes within NFR-2002; `git diff` on `package.json` and `pyproject.toml` dependencies empty; a re-run of extract and train on the small recipe of NFR-2005 reproduces identical extract output and model JSON on the same machine.
- VC-2021 (BR-2007): `git diff` of existing golden fixtures and of the `STRATEGY_NAMES` assertion is empty; `PLAY_POLICY_NAMES` assertion changes only by the three appended names.
- VC-2022 (BR-2001, BR-2005): a test pins the sha256 of the three model files and the policy names (a change fails it); `createGame` never yields a strategy containing `plan-play-v1-explore`, for any preset or player count.
- VC-2023 (BR-2002): the same hand state with `trumpSuit` null and non-null, under every `french-52` preset's rules, selects `play-notrump-v1` and `play-trump-v1` respectively; and `play-extract` labels a row `no_trump` iff `trump_card` is null.
- VC-2024 (BR-2003): `--record plays` output contains no `hidden_*` column, and the TypeScript feature function takes no argument that carries another seat's hand (type-level check in the feature module's tests).
- VC-2025 (BR-2004): for 100 recorded play rows, `y` equals the `hand_points` of the same seat and hand in the game's recorded results.
- VC-2026 (BR-2006): a test reads `evaluation/gate.txt` and fails if `GameService.createGame` seats `…+split-play-v1` for `argentina-fidepo` while the file lacks `gate: met` or shows a 6-player p95 above 2 ms; no code path chooses the seated strategy from the file at runtime.
- VC-2027 (end to end): a smoke recipe (3 players, 20 games, `--record plays`, then `play-extract`, `play-train --smoke` (one grid cell), `play-export --smoke --out-dir <temp dir>`) exits 0 and writes the three model files; a TypeScript test parses them with the model parser, builds `createSplitPlayPolicy(models)` and plays a complete 3-player `argentina-fidepo` game, every card legal; `pnpm eval-plays --preset argentina-fidepo --players 3 --games 20 --bid tree-bid-v3 --candidate split-play-v1` (shipped models) prints `gate: not evaluated (partial run)`, the `trump hands` and the `no-trump hands` lines and exits 0.

## 9. Open Questions

None.

## 10. Assumptions

- A-1: `hand_points` is already a label column of play rows in `--record all` runs (spec 12 / 15 schema).
- A-2: New games store `playedTricks`, so history is non-null in normal play; the fallback of FR-2032 covers older stored mid-hand states.
- A-3: A greedy per-card value model trained on `plan-play-v1` self-play may not beat a 600-rollout search; the gate decides, and "not seated" is an acceptable outcome (cf. spec 18, spec 19).
- A-5: Constants are starting values with these reasons, not optimised: exploration 10 % gives off-policy coverage at one random card per ~10 decisions, at the price of noisy continuations in the label; 10,000 games per player count gives about 1.4–1.6 million no-trump rows per player count (3 no-trump hands × maximum-hand tricks × seats = 144–156 decisions per game) and several times more trump rows before sampling; the sampling and size caps keep training and the bundle bounded; the four-count conjunction gate is strict by intent (an unseated outcome is acceptable, A-3).
- A-4: Only the chosen card of each decision has an observed label; exploration (10 %) supplies off-policy cards, and the offline "better than state-only" check (FR-2022) is a sanity bound, not a measure of playing strength.
