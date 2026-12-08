# Iteration 5: `tree-bid-v4` strategy and model parser

## Criteria results
- PASS: VC-1806 `pnpm vitest run tests/unit/players/bid-q4.test.ts`: `features_version: 2` and a model with `heads.made` deleted both throw `BidQ4ModelError`; also every missing top-level field, other feature names, 48 names, wrong schema, empty play_policy, a tree feature out of 0..48, `null`.
- PASS: VC-1812 (TS half) same file: 200 seeded bidding views (random-strategy games, 3..6 players): the strategy equals a plain in-test re-implementation (own tree walk, fround, logistic, clamp); chosen id is always among the legal moves; on dealer views the total never equals the cards (`dealerViews > 0`); more than one distinct bid chosen; constant heads give the lowest legal bid on 50 views; two different rngs agree and a throwing rng is never read.
- PASS: VC-1813 same file: one `{suit:'O', rank:'R'}` card throws `UnsupportedDeckError`; a no-trump 17-card hand, 3 players, bids 0..17 returns a legal bid.
- PASS: VC-1819 `pnpm vitest run tests/unit/players/frozen-models.test.ts`: SHA-256 literals of bid-tree-v1.json, bid-q-v2.json, bid-q-v3.json and four fixtures (equal to `main`); 20 seeded games (players 3..6 cycling, seeds `frozen-v3-<i>`) of `tree-bid-v3+plan-play-v1` hashed move-id transcripts recorded now (also recorded with the pre-refactor bid-q-model.ts: identical).
- PASS: VC-1821 same bid-q4 test: `SCORE_BONUS === 10`; package.json `dependencies` equal `{@noble/hashes 2.4.0, @vercel/blob 2.9.0, next 16.4.6, react 19.3.1, react-dom 19.3.1, zod 4.6.7}`.
- PASS: `pnpm typecheck`, `pnpm lint`, `pnpm test` (see result below).
- PASS: artifacts: CONTEXT.md, DECISIONS.md D-004, this record.

## Commit
SHA: see `git log` (`Spec 18: tree-bid-v4 strategy and model parser`).

## Files
Added: `src/players/models/bid-q4-model.ts`, `src/players/strategies/q4-bid.ts`, `tests/unit/players/bid-q4.test.ts`, `tests/unit/players/frozen-models.test.ts`, `tests/unit/support/q4-synthetic-model.ts`. Changed: `src/players/models/bid-q-model.ts` (exports only, see D-004), CONTEXT.md, DECISIONS.md. Registry untouched, nothing registered, no package.json change.

## Deviations
- `bid-q-model.ts` was refactored (tree schema factory, `walkEnsemble` with a float32 flag) instead of only exporting an existing function, because the existing walker has no `Math.fround` and the spec demands it for v4. v2/v3 behavior is unchanged (hashes, fixtures and transcripts identical).
- Frozen-play check uses 20 recorded SHA-256 transcripts rather than a fixture file or equality with `createQBidStrategy`.

## Gotchas
- Synthetic builder: `buildSyntheticQ4Model(overrides)`, `stump(feature, threshold, low, high, base)`, `constantEnsemble(v)`, `featureIndex(name)` in `tests/unit/support/q4-synthetic-model.ts`.
- Tie scores must be exactly equal: use `constantEnsemble` heads.

## For the next iteration
- Iteration 6 (Python train/export) must write `heads.tricks` and `heads.made`, each `{base_score, trees: [{feature, threshold, left, right, value}]}`, `made` = raw log-odds sum, thresholds comparable after `Math.fround(x)`, plus `schema: 'bid-q4'`, `features_version: 3`, `play_policy`, `trained_on: string[]`, `feature_names` (49).
- Iteration 9 registers `tree-bid-v4` via `createQ4BidStrategy(parseBidQ4Model(json))` and must update the three pinned `STRATEGY_NAMES` lists (registry.test.ts, to-bid-composition.test.ts, tree-bid-v1.test.ts).
