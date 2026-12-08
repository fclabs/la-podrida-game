# Iteration 3: Feature set v3 (Python)

## Criteria results
- PASS: VC-1804 `cd ml/bid-model && uv run pytest tests/test_features_v3.py`: 15 passed. Fixture `tests/fixtures/bid-q4-features.json` (240 rows, same file as the TS test) recomputed within 1e-9 on all 49 values; names equal `FEATURE_NAMES_V3`.
- PASS: sabotage: parametrized test monkeypatches `top_trump_run` (always 0 / trump count) and asserts the fixture comparison raises AssertionError.
- PASS: VC-1805 (Python): n_ak_suits 2 for A♠K♠A♥K♥Q♥ with trump ♦ (ids `AS KS AH KH QH`, trump `5D`); top_trump_run 2/0/3 for {A,K,J}/{K,Q,J}/{A,K,Q}; bid_spread_before 0 for first bidder and one prior bid, 1 for bids 1,3; last_bid_before 0 for first bidder, previous seat's bid otherwise; no-trump trump_run and top_trump_run 0.
- PASS: shared features: first 38 values equal `bid_features_v2` on every row.
- PASS: `cd ml/bid-model && uv run pytest`: 59 passed.
- PASS (new files): `uv run ruff check` and `ruff format` on `features_v3.py` and `test_features_v3.py` clean.
- NOTE (pre-existing, not caused here): `uv run ruff check .` reports E501/I001/B905 in `cli.py` and `q_model.py`, and `uv run ty check` one `walk_q` diagnostic in `q_model.py`. Unchanged on the base commit; left alone (out of scope, "do not change existing behavior").
- PASS: artifacts: CONTEXT.md, this record. No decision made (DECISIONS.md unchanged).

## Commit
SHA: see `git log` (`Spec 18: feature set v3 (Python)`).

## Files
Added: `ml/bid-model/src/bid_model/features_v3.py`, `ml/bid-model/tests/test_features_v3.py`. Changed: CONTEXT.md, this record.

## Deviations
None. `bid_features_v3` follows D-002; `bid_candidate_features_v3` delegates to v2's `bid_candidate_features`. `last_bid_before` treats a None previous bid as 0 (as the TS `?? 0`).

## For the next iteration
- Iteration 6 can import `FEATURE_NAMES_V3`, `bid_features_v3`, `bid_candidate_features_v3` from `bid_model.features_v3`; model input = `[*x, *tail]` (49).
- Python lint/type baseline has pre-existing findings in `q_model.py`/`cli.py`; touching those files will surface them (run `ruff check` on changed files only, or fix them deliberately).
