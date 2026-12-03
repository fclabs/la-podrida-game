# DECISIONS

## D-001: Optional `name` parameter on `createQExploreBidStrategy` (Iteration 1)
Context: `tree-bid-v3-explore` must wrap `tree-bid-v3` with the same exploration as `tree-bid-v2-explore`; the name was hard-coded.
Decision: `createQExploreBidStrategy(base, name = 'tree-bid-v2-explore')`; the returned strategy's `name` and its internal error message use `name`. rng use is unchanged. Tie handling stays "first nearest in move order", which is the lower bid because legal bids ascend; a test pins it.
Rejected: a second factory or copying the file (duplicates the exploration logic); a mandatory name argument (would change the v2 call site).
Consequences: the v2 call site and name are unchanged; later iterations pass composites such as `tree-bid-v3-explore+plan-play-v1` to the generator.
