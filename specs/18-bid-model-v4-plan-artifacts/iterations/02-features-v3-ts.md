# Iteration 2: Feature set v3 (TypeScript) and the shared fixture

## Criteria results
- PASS: VC-1805 and VC-1804 (TS half): `pnpm vitest run tests/unit/players/bid-features-v3.test.ts tests/unit/players/bid-features.test.ts` (2 files, 22 tests). A-K suits (2 for the spec hand), top_trump_run 2/0/3, spread 0 for first bidder and one prior bid, last_bid_before, no-trump zeros, fixture recomputed within 1e-9 on all 240 rows.
- PASS: fixture coverage (asserted in the test): 240 rows (60 per player count 3,4,5,6), 32 no-trump, 68 first-bidder, 52 dealer rows, hand sizes 1..17.
- PASS: no regression of shared features: the same test checks the first 38 values equal `bidFeaturesV2` and the last 5 equal `bidCandidateFeatures` on every row.
- PASS: determinism: `pnpm tsx scripts/make-bid-q4-fixture.ts` twice, identical sha1 (e73a4885...).
- PASS: `pnpm typecheck` (exit 0), `pnpm lint` (eslint + prettier, clean after ignoring the generated fixture).
- PASS: `pnpm vitest run tests/unit/players/bid-q.test.ts tests/unit/players/tree-bid-v2-explore.test.ts tests/unit/players/tree-bid-v3-explore.test.ts` (with the two above: 5 files, 41 tests); `pnpm vitest run tests/unit/players/tree-bid.test.ts tests/unit/players/tree-bid-v1.test.ts`: 2 files, 14 passed, 2 skipped.
- PASS: artifacts: CONTEXT.md, DECISIONS.md D-002, this record.

## Commit
SHA: see `git log -1` (`Spec 18: feature set v3 (TypeScript) and shared fixture`).

## Files
Added: `src/players/features/bid-features-v3.ts`, `scripts/make-bid-q4-fixture.ts`, `tests/fixtures/bid-q4-features.json`, `tests/unit/players/bid-features-v3.test.ts`.
Changed: `.prettierignore` (the generated fixture), CONTEXT.md, DECISIONS.md.

## Deviations
- New script `scripts/make-bid-q4-fixture.ts` instead of extending `make-bid-fixtures.ts`; no package script (the existing generator has none).
- `.prettierignore` gained the fixture line (same as the other generated fixtures).
- `bidCandidateFeaturesV3` returns only the 5 tail numbers (like v2's `bidCandidateFeatures`); it delegates to it (indices of the first 29 names are unchanged in the 44-vector).

## Flags
- FEATURE ORDER DECISION (D-002): six new features at positions 39..44, candidate features at 45..49. Python (Iteration 3) and the model (Iteration 6) must follow it.
- The fixture `tests/fixtures/bid-q4-features.json` is read by the Python test in Iteration 3. Shape: `{ features_version: 3, names: [49], rows: [{ input: BidInput, bid, x: [49] }] }`. `input` keys are snake_case (`n_players, cards_dealt, dealer, seat, trump_card, your_hand, bids_so_far`); `x` = situation 44 then candidate 5.

## For the next iteration
- Port `bidFeaturesV3` to `ml/bid-model/features_v3.py` reusing `features_v2.py`; trump suit is the last char of `trump_card`; rank order 2..10,J,Q,K,A = 2..14.
- Read the fixture's `x` and compare all 49 values within 1e-9; the fixture's games are `baseline-v1` seeded `bidq4fix-<n>-<g>`.
