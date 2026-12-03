# CONTEXT: Bid model v4 (`tree-bid-v4`), state after Iteration 6

Authority: spec `specs/18-bid-model-v4.md`, plan `specs/18-bid-model-v4-plan.md`. Artifacts carry state only.

## Current state

- Iterations 1-6 done (6: Python `q4-extract` and `q4-train`, no export yet): data strategy `tree-bid-v3-explore` is registered (never seated); feature set v3 exists in TypeScript and Python, verified against one shared fixture. `eval-bids-q` has the paired gate mode (Iteration 4). The q4 model parser, scoring and `createQ4BidStrategy` exist (Iteration 5, tested on a synthetic model) but nothing is registered: no real q4 model file and no `tree-bid-v4` in the registry yet.
- Seated AI for `argentina-fidepo` is still `tree-bid-v3+plan-play-v1` (`src/service/game-service.ts` ~line 190, pinned by `tests/unit/service/seat-strategy.test.ts`).
- `plan-play-v2` exists and stays registered, not seated; do not touch it. `plan-play-v1` is the play policy `<P>` (spec A-1801).
- `tree-bid-v1/v2/v3`, their JSON files and `plan-play-v1` must never change.

## File map

- `src/players/registry.ts`: `STRATEGIES` map (`random`, `baseline-v1`, `baseline-v1-tobid`, `tree-bid-v1`, `tree-bid-v1-explore`, `tree-bid-v2`, `tree-bid-v2-explore`, `tree-bid-v3`, `tree-bid-v3-explore`), `STRATEGY_NAMES`, `PLAY_POLICIES` (`to-bid-v1`, `plan-play-v1`, `plan-play-v2`), `getStrategy` with composites `<bid>+<play>`.
- `src/players/strategies/explore-q-bid.ts`: `createQExploreBidStrategy(base, name = 'tree-bid-v2-explore')`.
- `src/players/strategies/explore-bid.ts`: `EXPLORE_PERCENT = 40`.
- `src/players/strategies/q-bid.ts`: `bidInputOf(view)`, `createQBidStrategy(model, name = 'tree-bid-v2')` (filters bid moves, `predictBidValues`, ties to the lower bid, no rng, `rankValue` on every hand card so non-french-52 throws `UnsupportedDeckError`).
- `src/players/models/bid-q-model.ts` (`BidQModelSchema`, `parseBidQModel`, `predictQ`, `predictBidValues`; thresholds `Math.fround(x) <= threshold`); model files `bid-q-v2.json` (887,275 B), `bid-q-v3.json` (892,670 B), `bid-tree-v1.json`.
- `src/players/models/bid-q-model.ts` also exports (Iteration 5, D-004) `treeSchemaFor(width)`, `QTree`, `walkEnsemble(base, trees, x, float32)`; `predictQ` = `walkEnsemble(..., false)`.
- `src/players/models/bid-q4-model.ts` (Iteration 5): `SCORE_BONUS = 10`, `BidQ4ModelError`, `TreeEnsemble` (`{base_score, trees}`), `BidQ4Model` (`schema 'bid-q4'`, `features_version`, `play_policy`, `trained_on`, `heads {tricks, made}`, `feature_names` 49), `parseBidQ4Model(json)` (throws `BidQ4ModelError`), `predictBidScores(model, x44, bids)` = `T + 10 * clamp(logistic(M), 0, 1)` with float32 comparison.
- `src/players/strategies/q4-bid.ts` (Iteration 5): `createQ4BidStrategy(model, name = 'tree-bid-v4')`: french-52 guard, highest score, ties to lower bid, no rng, `playPolicy: model.play_policy`; non-bid decisions go to `chooseToBidPlay`.
- Tests (Iteration 5): `tests/unit/players/bid-q4.test.ts`, `tests/unit/players/frozen-models.test.ts` (SHA-256 of v1-v3 models and 4 fixtures; 20 hashed game transcripts of `tree-bid-v3+plan-play-v1`), `tests/unit/support/q4-synthetic-model.ts` (`buildSyntheticQ4Model`, `stump`, `constantEnsemble`, `featureIndex`).
- `src/players/features/bid-features-v3.ts` (Iteration 2; `FEATURES_V3_VERSION = 3`, `EXTRA_FEATURE_NAMES_V3`, `SITUATION_NAMES_V3` (44), `FEATURE_NAMES_V3` (49), `bidFeaturesV3`, `bidCandidateFeaturesV3`); order in DECISIONS D-002.
- `src/players/features/bid-features-v2.ts` (`FEATURES_V2_VERSION`, `FEATURE_NAMES_V2`, `bidFeaturesV2`, `bidCandidateFeatures(x, bid)`) over `BidInput` from `bid-features.ts`.
- Tests added/changed in Iteration 1: `tests/unit/players/tree-bid-v3-explore.test.ts` (new), and the pinned `STRATEGY_NAMES` lists in `registry.test.ts`, `to-bid-composition.test.ts`, `tree-bid-v1.test.ts`. Any later strategy registration must update all three.
- `scripts/eval-bids-q.ts` (Iteration 4): exports `runCli(argv, io, resolve = getStrategy)`, `CliIo`, `Resolve`; options `players`, `games` (2000), `seed-prefix` (`eval-q`), `model`, `baseline`, `candidate`; `mixed(a, b, players, games, prefix)` identifies seats by index (so `a === b` works) and returns points/made intervals plus both made rates; `interval(xs)`; runs as a script only when it is the entry point. Test: `tests/unit/scripts/eval-bids-q.test.ts` (legacy output literal, pair mode, mismatch via a stub resolver).
- Fixtures: `tests/fixtures/bid-q4-features.json` (`{features_version: 3, names, rows: [{input, bid, x}]}`, 240 rows, generator `scripts/make-bid-q4-fixture.ts`, prettier-ignored; read by Python in Iteration 3), `tests/fixtures/bid-features.json`, `bid-q-predictions.json`, `bid-q-v3-predictions.json` (`{features_version, cases}`), generator `scripts/make-bid-fixtures.ts`.
- Python `ml/bid-model/` (uv, `scikit-learn~=1.7.0`, Python 3.14): `cli.py` (extract, train, export, q-extract, q-train, q-export, q4-extract, q4-train), `features.py`, `features_v2.py`, `features_v3.py` (Iteration 3: `FEATURES_V3_VERSION`, `EXTRA_FEATURE_NAMES_V3`, `SITUATION_NAMES_V3`, `FEATURE_NAMES_V3`, `bid_features_v3(bid) -> 44 numbers`, `bid_candidate_features_v3(x, bid) -> 5 numbers`), `q_model.py` (`extract_q`, `_split` by `fnv1a32(game_id) % 100`, `_tree_arrays`, `walk_q`, `train_q`, `export_q`), `q4_model.py` (Iteration 6, below), `export.py`, `io.py`, `train.py`; tests in `ml/bid-model/tests/` (`test_features_v3.py` reads `tests/fixtures/bid-q4-features.json`, includes VC-1805 cases and a sabotage test).

## Public interfaces

- Python `bid_model/q4_model.py` (Iteration 6). `extract_q4(run_ids, datasets, out, fraction=0.4, seed=1)`: keeps `play_mode == 'to-bid'` rows (each is the played bid; no flag column), writes `out/<run>-<shard>.parquet` with `game_id, hand_index, seat`, the 49 `FEATURE_NAMES_V3` columns (model input = `[*bid_features_v3, *bid_candidate_features_v3]`, so `bid` is a column) and `hand_tricks_won`, `hand_points`, `made` (= tricks == bid). Allow-listed columns only, never `hidden_*`.
- `train_q4(features_dir, out, runs, seed=1, play_policy='plan-play-v1', grid=GRID_FULL, max_bytes=2_000_000, report_variants=False, v3_model=DEFAULT_V3_MODEL (dict or path), candidate_override=None, echo=print) -> Q4TrainResult`. Features are cast to float32 for every fit; thresholds are floored to float32 (D-005). Writes `q4-model.json` (keys in order `schema, features_version(3), play_policy, trained_on, heads{tricks,made}{base_score,trees}, feature_names`; compact one-line JSON via `export.dump_model`), `q4-metrics.json` (rows per split, params, MSEs, variants), `train-failed.txt` (no pair fits, or gate failed; stale files cleared at start). Raises `BidModelError` (CLI exit 1). `Grid`, `GRID_FULL` (iter {400,800} x leaves {31,63,127} x lr {0.05,0.08}, min_samples_leaf 200), `GRID_SMALL` (tests), `select_pair(t_fits, m_fits, fixed_bytes, max_bytes)`, `HeadFit`, `calibration(pred, observed)`.
- CLI: `bid-model q4-extract --run-id R... --out DIR [--datasets D] [--fraction 0.4] [--seed 1]`; `bid-model q4-train --features DIR --out DIR --run-id R... [--seed 1] [--play-policy plan-play-v1] [--report-variants] [--max-bytes 2000000] [--v3-model PATH] [--grid-small]`. `--grid-small` and `--max-bytes` are test knobs; real runs use neither. Real runs should set `OMP_NUM_THREADS=1` for the byte-identical guarantee.
- The heads are re-checked by `walk_q` on 300 test rows (1e-9) before the file is written; export (Iteration 7) reads `q4-model.json`; scikit-learn estimators are NOT saved yet (Iteration 7 decides how to get 10,000-row reference predictions).

- `createQExploreBidStrategy(base: AIStrategy, name = 'tree-bid-v2-explore'): AIStrategy`. rng use: explore when `rng.int(0, 99) < EXPLORE_PERCENT`; offset `OFFSETS[rng.int(0, 3)]` over `[-2,-1,1,2]`; target clamped to `0..cards`; nearest legal bid, ties to the lower (legal bids ascend, first nearest wins). Non-bid decisions pass through to `base`.
- `getStrategy('tree-bid-v3-explore')` and composites such as `tree-bid-v3-explore+plan-play-v1` resolve.
- `AIStrategy.choose(view, moves, rng, knowledge?)`; optional `readonly playPolicy?: string` (Iteration 4; the play policy a bid model was trained for, set by the v4 factory in Iteration 5; the registry's composites do NOT copy it).
- `pnpm eval-bids-q --baseline <n> --candidate <n> [--players k] [--games g] [--seed-prefix p]`: both given together, validated with the resolver (`eval-bids-q: unknown strategy <n>`, exit 1, no game). Per count prints a header line, `made-bid candidate x%  baseline y%  diff ...pp [lo, hi]`, `points/seat/game candidate − baseline +d [lo, hi]`, `<n>p: pass|fail` (pass = points low > 0 and made diff >= 0); then optional `play-policy mismatch: model <x>, composite <y>` and one of `gate: met`, `gate: not met (failing: 3p, ...)`, `gate: not met (play-policy mismatch)`, `gate: not evaluated (partial run)`. Mismatch beats partial and failing. Exit code 0 whatever the verdict. Mismatch check: `resolve(<bid part of candidate composite>).playPolicy` vs `<P>`; plain candidate: no check; baseline never checked.

## Conventions & invariants

- Never add npm `dependencies` (BR-1807). Node 24 expected (this machine runs 26: engine warning is harmless). pnpm 10.
- Run everything from the repo root; stage files explicitly by path; never bare `git stash`.
- Explore strategies are for data generation only, never seated.
- q4 training: two heads fitted once per grid cell (12 per head), all (T, M) pairs scored `val MSE(T) + val log loss(M)`, tie: smaller file, then earlier cell; gate (a) is test MSE of `T + 10 clamp(sigmoid(raw M))` vs `hand_points`, must be strictly below `tree-bid-v3`'s on the same rows. Run `q4-train` with `OMP_NUM_THREADS=1`.
- Frozen: v1-v3 strategies and models, `plan-play-v1`, existing fixtures.

## Commands

`pnpm typecheck`, `pnpm lint` (eslint + prettier), `pnpm test`, `pnpm vitest run <files>`, `pnpm test:sim`, `pnpm simulate --players 5 --games 1000 --strategy <name>`, `pnpm bench-moves`, `pnpm eval-bids-q`, `pnpm generate-data run|validate`, `cd ml/bid-model && uv run pytest` (78 tests), `uv run ruff check .`, `uv run ty check` (both already report pre-existing issues in `cli.py`/`q_model.py`; do not fix as a side effect; new files are clean). `pnpm vitest run tests/unit/players` takes over 3 minutes.

- Python mirror: `bid_features_v3(BidInput)` (44), `bid_candidate_features_v3(x, bid)` (5); input is `[*x, *tail]`.
- `bidFeaturesV3(input): number[]` returns the 44 situation numbers; `bidCandidateFeaturesV3(x, bid): number[]` returns the 5 candidate numbers; model input is `[...x, ...tail]` = 49. No-trump: trump_run = top_trump_run = 0, all suits are off-suits for `n_ak_suits`.

## Known gaps

- Everything after Iteration 6 of the plan (q4-export in Python and the reference check, registration of `tree-bid-v4`, seating gate run, data round 4, docs).
