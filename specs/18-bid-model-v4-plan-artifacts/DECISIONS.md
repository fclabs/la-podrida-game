# DECISIONS

## D-001: Optional `name` parameter on `createQExploreBidStrategy` (Iteration 1)
Context: `tree-bid-v3-explore` must wrap `tree-bid-v3` with the same exploration as `tree-bid-v2-explore`; the name was hard-coded.
Decision: `createQExploreBidStrategy(base, name = 'tree-bid-v2-explore')`; the returned strategy's `name` and its internal error message use `name`. rng use is unchanged. Tie handling stays "first nearest in move order", which is the lower bid because legal bids ascend; a test pins it.
Rejected: a second factory or copying the file (duplicates the exploration logic); a mandatory name argument (would change the v2 call site).
Consequences: the v2 call site and name are unchanged; later iterations pass composites such as `tree-bid-v3-explore+plan-play-v1` to the generator.

## D-002: Feature order of v3 and the no-trump rule (Iteration 2) -- the "feature order decision"
Context: spec 18 says 49 numbers (v2's 38 situation + 5 candidate-dependent, plus six new) but not where the six go. Verified in code: `bidFeaturesV2` returns the 38 situation features and `bidCandidateFeatures(x, bid)` returns the 5 candidate-dependent ones separately; the model concatenates them (43).
Decision: positions 1..38 = v2's 38 situation names, same order; 39..44 = `trump_run`, `top_trump_run`, `n_ak_suits`, `n_low_cards`, `bid_spread_before`, `last_bid_before`; 45..49 = `bid`, `bid_minus_est`, `bid_minus_unclaimed_pb`, `bid_minus_fair`, `bid_ratio`. `bidFeaturesV3(input)` returns the 44 situation numbers; `bidCandidateFeaturesV3(x, bid)` returns the 5 tail numbers; the model input is `[...x, ...tail]` (49). Python (Iteration 3) and the model (Iteration 6) must follow this order.
No-trump rule: with `trump_card` null, `trump_run` and `top_trump_run` are 0 and every suit counts as off-suit for `n_ak_suits`. `trump_run` counts runs of consecutive `rankValue`s (2..14, no ace-low); `last_bid_before` is 0 for the first bidder (pos 0) and otherwise the bid of seat `(seat-1) mod n`; `bid_spread_before` is the population sd.
Rejected: appending the six after the 5 candidate features (x could not be built once with only the tail changing).
Consequences: spec 18 numbering (#44..49) is by definition order, not vector position.

## D-003: Gate verdict precedence and `playPolicy` on `AIStrategy` (Iteration 4)
Context: FR-1808 / BR-1801 require a play-policy mismatch to make the gate `not met`; a partial run or failing cells can coincide.
Decision: (1) Optional `readonly playPolicy?: string` on `AIStrategy` (src/players/player.ts); Iteration 5's v4 factory sets it from the model's `play_policy`. (2) The registry is NOT changed: composites do not copy the field; `eval-bids-q` reads it from the bid part of the candidate composite resolved separately (`resolve(name.split('+')[0]).playPolicy`), compared with the part after `+`. `runCli` takes an injectable resolver (default `getStrategy`) so tests use a stub. (3) Precedence of the final line: play-policy mismatch > partial run > failing counts > met; the mismatch line is printed before the gate line. Plain-name candidate: no check; baseline: never checked. (4) Exit code stays 0 whatever the verdict.
Rejected: copying `playPolicy` into `composeStrategy` (touches the registry, which this iteration must not change); letting a partial run mask a mismatch.
Consequences: Iteration 5 only has to set `playPolicy` on the bid strategy it registers.

## D-004: Ensemble layout of the q4 heads and a shared walker (Iteration 5)
Context: spec 18 section 7.1 says each head uses "the same node layout as bid-q-model.ts" and compares `Math.fround(x) <= threshold`, but does not say whether a head carries `base_score`; the existing `predictQ` compares float64 and is frozen for v2/v3.
Decision: `TreeEnsemble = { base_score: number, trees: Tree[] }` (same five arrays per tree: feature, threshold, left, right, value; leaf feature -2). Head `made` stores the raw log-odds sum (`base_score` + leaves). Python (Iteration 6) must export both heads with `base_score` and float32-comparable thresholds. `bid-q-model.ts` now exports `treeSchemaFor(width)`, `QTree` and `walkEnsemble(base, trees, x, float32)`; `predictQ` calls it with `float32 = false` (v2/v3 behavior unchanged, hashes and fixtures unchanged), q4 calls it with `true`.
Rejected: copying the walker; applying fround to v2/v3 (behavior change).
Consequences: the v4 JSON written in Iteration 6 must include `heads.tricks.base_score` and `heads.made.base_score`; `parseBidQ4Model` rejects a head without it.

## D-005: q4 training details: float32 inputs, floored thresholds, pair score, tie rule (Iteration 6)
Context: spec 18 FR-1804/FR-1805 leave open how thresholds become `Math.fround`-comparable, the L2 term, and the exact pair-score and tie rules.
Decision: (1) every feature is cast to float32 (stored as float64) before every fit and prediction, and each exported threshold is the largest float32 <= the scikit-learn threshold, so `Math.fround(x) <= threshold` equals scikit-learn's comparison exactly; Iteration 7's reference predictions must use the same cast. (2) Pair score = head-T validation MSE (on `hand_tricks_won`) + head-M validation log loss (on `made`); file size is computed exactly (fixed fields + both heads, asserted equal to the written file); pairs above the cap are never written. Ties: smaller file, then lower T cell index, then lower M cell index (cells ordered max_iter, leaves, lr as in the spec). (3) `l2_regularization=1.0` as in the v2/v3 recipe in `q_model.py`. (4) Variants A and B use the selected head-T cell's hyper-parameters on `hand_points`; A uses the 43 v2 inputs, B all 49; C is the candidate and the same number as gate (a). (5) Gate failure also writes `train-failed.txt`. (6) Every row of the extract is the played bid, so gate (a) uses all test rows.
Rejected: float64 thresholds (would differ from TypeScript near ties); rounding thresholds to nearest float32 (can flip a comparison).
Consequences: the TS parser accepts the file as is; Iteration 7 must cast features to float32 when recomputing scikit-learn predictions.

## D-006: `q4-export` takes `--features`; estimators saved by `q4-train` (Iteration 7) -- spec 7.3 completion
Context: FR-1806 checks 10,000 rows of the test split against scikit-learn, but the 7.3 command line only names `--model`, `--out`, `--fixture`; and the fitted estimators were not kept.
Decision: (1) `q4-export` takes `--features DIR` (the test split source) and optional `--rows` (fixture rows, default 200); full command: `bid-model q4-export --model DIR/q4-model.json --features FEATURES --out ../../src/players/models/bid-q-v4.json --fixture ../../tests/fixtures/bid-q4-predictions.json`. (2) `q4-train` saves the two selected fitted estimators as `q4-estimators.joblib` next to `q4-model.json` (joblib ships with scikit-learn; written only on success, after the model; cleared at start); `q4-model.json` bytes and VC-1807 are unchanged. `q4-export` loads them (never refits; missing file -> exit 1). (3) The check walks the reloaded output with `_walk_many` on float32-cast rows (head M against `decision_function`), and re-walks all fixture values; mismatch deletes both outputs. (4) Fixture rows carry `input`, `legal_bids`, per-bid `tricks`, `made_raw`, `scores` and `chosen`.
Rejected: refitting in export (hours on real data); `predict_proba` for head M.
Consequences: Iteration 9 must run q4-train and q4-export on the same machine/output dir; a q4 output dir made before this iteration lacks the joblib file and must be retrained.

## D-007: `q4-extract` keeps bid rows with null or `to-bid` play_mode (Iteration 9) -- extractor fix
Context: `extract_q4` kept only `play_mode == 'to-bid'` rows. The recorder (`scripts/datagen/recorder.ts` `playModeOf`) has no case for `tree-bid-v3` / `tree-bid-v3-explore`, so every round-4 bid row has `play_mode: null`; the first run kept 0 of 26,250,000 rows. Iteration 6 tests used synthetic `to-bid` rows and missed it.
Decision: operator-approved. `extract_q4` keeps rows with `decision_type == 'bid'` and `play_mode` null or `to-bid`; `natural` rows (baseline-v1 bids not chosen by a model) are dropped. Real data: 10,500,307 of 26,250,000 rows kept at fraction 0.4. Tests: `test_q4_extract.py` (natural dropped; new null-play_mode regression).
Rejected: fixing the recorder and regenerating the datasets (about 6 h 45 min, datasets already validated); keeping only `play_mode is null`.
Consequences: `q_model.py` (round 3) and the recorder are unchanged; a future strategy with `natural` play_mode would be dropped by design.

## D-008: Document the negative gate result in the human docs (Iteration 11)
Context: the plan assumed the gate was met (docs would say v4 is seated). It was not met (`gate: not met (failing: 3p, 4p, 5p, 6p)`), and the operator chose to document the negative result.
Decision: `docs/bid-model.md` section 9 describes `tree-bid-v4` as built, registered and NOT seated, with intent, commands, measured numbers (offline, attribution, gate intervals, bench, size, cost), the outcome and limitations, stated factually and including that the new features alone did not help offline. The seated composite `tree-bid-v3+plan-play-v1` is left unchanged in every doc and in src; only registered-strategy-name lists gained `tree-bid-v3-explore` and `tree-bid-v4`. `docs/card-play-model.md` (not in the plan's list) was also updated because it enumerates the names.
Rejected: omitting the model from the docs (loses the evidence and the reproducible pipeline); editing seating text (nothing was seated).
Consequences: D-001..D-007 are all reflected in section 9 (explore name and rng use; feature order and no-trump rule; gate verdict precedence and `play_policy`; head layout, float32 thresholds, pair score and ties; `q4-export --features` and saved estimators; the extractor null-`play_mode` rule), except the `name` parameter of `createQExploreBidStrategy` (D-001 detail), which is internal.
