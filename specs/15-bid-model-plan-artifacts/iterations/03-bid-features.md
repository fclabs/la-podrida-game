# Iteration 3: TypeScript bid features and parity fixture

Commit: see the orchestrator report. Message: `Phase 15 (3/11): TypeScript bid features and parity fixture`.

## Criteria results

| Criterion | Command | Result |
|---|---|---|
| VC-1533 TS half (200-row fixture + hand-computed cases) | `pnpm vitest run tests/unit/players/bid-features.test.ts` | PASS (11 tests) |
| Fixture coverage (no-trump, dealer forbidden >= 0, sizes 1 and 10, null bids) | same test file | PASS |
| Regeneration is byte-identical | `pnpm tsx scripts/make-bid-fixtures.ts` twice, md5 equal; `git diff` empty after commit | PASS |
| BR-1507 (`FEATURES_VERSION` 1, 29 names) | same test file | PASS |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS |

## Files

Added: `src/players/features/bid-features.ts`, `scripts/make-bid-fixtures.ts`, `tests/fixtures/bid-features.json`, `tests/unit/players/bid-features.test.ts`, this record.
Changed: `.prettierignore` (fixture, D-006), `CONTEXT.md`, `DECISIONS.md` (D-006, D-007).

## Deviations

`.prettierignore` edited (not in the plan's Touches) because lint would fail otherwise (D-006).

## Gotchas

- The fixture has 1,050 situations; row `i` is situation `floor(i * 1050 / 200)`. Seeds are `bidfix-<g>`, game ids the same.
- 5 players, french-52: max hand is 10 cards. In the fixture: 30 no-trump rows, 36 rows with `forbidden_bid >= 0`, all 200 have a hand size from 1 to 10.
- Card id `10S` has a 2-char rank; parse with last char = suit.
- Fixture JSON uses `JSON.stringify(..., null, 1)`; floats are written at full precision (e.g. `est_baseline`), the Python test should use `abs(a - b) <= 1e-9`.

## For the next iteration

- Fixture: `tests/fixtures/bid-features.json` = `{ "features_version": 1, "feature_names": [29], "rows": [ { "input": BidInput, "features": [29 numbers] } ] }`.
- `BidInput` keys (snake_case, same as dataset columns): `n_players, cards_dealt, dealer, seat, trump_card (string|null), your_hand (string[]), bids_so_far ((number|null)[])`.
- Feature order: n_players, cards_dealt, pos, is_dealer, bidders_left, has_trump, fair_share, sum_bids_before, tricks_unclaimed, unclaimed_per_bidder, max_bid_before, mean_bid_before, n_zero_bids_before, forbidden_bid, n_trumps, top_trump_rank, n_trumps_high, n_aces_off, n_kings_off, n_queens_off, n_kings_alone, n_voids, n_singletons, n_doubletons, longest_suit, longest_off_suit, hcp, est_baseline, n_top_in_suit.
- Readings of the edge cases are in D-007; Python must match. `est_baseline` uses the 7.1 table (trump `0.1 + 0.9*((r-2)/12)^2`, off-suit A .75, K .4, Q .2). In extract, `n_players = len(bids_so_far)` and `cards_dealt` is the dataset column.
- Iteration 4 adds `ml/` to `.prettierignore`.
