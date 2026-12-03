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
