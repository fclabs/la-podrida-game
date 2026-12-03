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
