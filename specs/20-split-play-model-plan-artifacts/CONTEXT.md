# CONTEXT: spec 20 split-play-model (FINAL: shipped system after Iteration 16)

## 1. Outcome in one paragraph
`split-play-v1` (two per-card value models: trump hands and no-trump hands) and `single-play-v1` (one model for all hands) are built, trained, exported, registered and shipped, with a repeatable pipeline and human documentation. The gate evaluation printed `gate: not met (FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]` (split is worse than `plan-play-v1` at every player count and in both regimes), so the policy is NOT SEATED. The seated strategy is unchanged: `argentina-fidepo` AI seats play `tree-bid-v3+plan-play-v1`; every other preset plays `random`. 6-player p95 decision time of the candidate: 0.14 ms (NFR-2001 holds, baseline 1.14 ms), but the gate, not speed, decides seating (D-035).

## 2. What is shipped (all committed)
- Generator: `--record plays` (play rows only, no `hidden_*`), `GENERATOR_VERSION = 4`, `SCHEMA_VERSION = 2`, `RECORD_MODES = ['all','bids','plays']` (`scripts/datagen/`; tests `tests/unit/datagen/record-plays.test.ts`).
- Policies in `src/players/registry.ts`: `PLAY_POLICY_NAMES = ['to-bid-v1','plan-play-v1','plan-play-v2','plan-play-v1-explore','split-play-v1','single-play-v1']` (the pre-spec list plus three appended names); `STRATEGY_NAMES` unchanged; `getStrategy('tree-bid-v3+split-play-v1')` resolves. `plan-play-v1-explore` = `plan-play-v1` with 10 % uniform random legal card (data generation only, never seated, BR-2005).
- Features: `src/players/features/play-features.ts` (29 features: State 13, Hand 4, Candidate 12) and `ml/bid-model/src/bid_model/play_features.py`, parity-checked on `tests/fixtures/play-features.json` (10,407 rows, 1e-9).
- Python pipeline (`ml/bid-model`, `uv run bid-model ...`): `play-extract`, `play-train [--smoke]`, `play-export [--smoke]` (`EXPECTED_GENERATOR_VERSION = 4`).
- Models: `src/players/models/play-{trump,notrump,single}-v1.json` (831,989 / 833,611 / 832,503 B; sha256 pinned in `tests/unit/players/play-models-shipped.test.ts` and `frozen-models.test.ts`); loader `src/players/models/play-model.ts`; policies `src/players/policies/split-play.ts`. Fixtures `tests/fixtures/play-split-predictions.json`, `play-features.json`, `play-synthetic-*.json`.
- Eval: `scripts/eval-plays.ts` supports `--candidate split-play-v1|single-play-v1` (regime lines, `FR-2041` gate line, no gate line for pairs with `single-play-v1`, `parseSixPlayerP95`).
- Smoke: `scripts/smoke-play-pipeline.sh` (about 26 s, byte-identical legs); opt-in `PLAY_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline/play-model-smoke.test.ts`.
- Seating pins: `tests/unit/service/seat-strategy.test.ts`, `seating-gate.test.ts`, `support/seating-rule.ts` (rule: seat split iff `evaluation/gate.txt` has `gate: met` AND 6p p95 <= 2 ms). `src/service/game-service.ts` not changed. Nothing reads gate.txt at runtime.
- Bundled models total 6,393,871 B (cap 10,000,000, D-031); each play model <= 1,500,000.
- Docs (standalone, no reference to spec/plan/artifacts): `docs/card-play-model.md` §9 (and §1, §1.1, §5, §7, §8 updated), `docs/development.md` (§12.1, §12.9, §19.2, §19.4, §19.8, §19.13, §22.4, §22.6, new §23), `docs/architecture.md` (layout, new paragraph), `docs/bid-model.md` (cross-references, 2/4 error text, size-cap line).

## 3. Evidence (in `evaluation/`)
- `gate.txt`: 1,000 paired games per count, seed prefix `eval-plays`, `--bid tree-bid-v3`, baseline `plan-play-v1`, one process. Split minus plan, points/seat/game: 3p -9.9 [-11.0, -8.8], 4p -5.5, 5p -5.0, 6p -3.4; made-bid -2.8 / -2.0 / -2.4 / -2.0 pp. Trump hands pts/seat/hand -0.28 / -0.20 / -0.23 / -0.21; no-trump -0.33 / -0.26 / -0.29 / -0.15 (all CIs below 0).
- `single-vs-split.txt`: split minus single points/seat/game 3p +1.5 [+0.5, +2.5], 4p +0.6 [-0.1, +1.3], 5p -1.1, 6p -1.0: no consistent gain from splitting.
- `cost.md`: generation 4,139 s (4 runs concurrent), extract 132 s, train 560 s (about 1.34 h elapsed, 3.09 h sequential, limit 24 h); gate 2,453 s, ablation 1,093 s.
- `training-report.md`: test MSE trump 17.152 / notrump 16.634 / single 16.945 vs state-only baselines 18.838 / 17.850 / 18.323 (all beat their baseline); chosen cell 400 x 31 for all.
- `data-recipe.md`, `data-play1.md`: runs `play1-3p`..`play1-6p`, 10,000 games each, `tree-bid-v3+plan-play-v1-explore` on every seat; made-bid rate 49.4 / 59.3 / 66.5 / 72.0 %; VC-2003 PASS for 3p-5p, WAIVED for 6p (D-029: 72.0 % above the 30-70 % band); 8,250,839 kept rows (trump 3,679,300, no_trump 4,571,539).

## 4. Where things are not in git
- Datasets: `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/` (frozen source copy `.../datagen-split-play/src/`). Features and trained models: `.data/features/play1/`, `.data/models/play1/` (git-ignored). Regeneration recipe: `evaluation/data-recipe.md`, `docs/card-play-model.md` §9.2/§9.4.

## 5. If you continue
- To seat the policy you would need a new evaluation with `gate: met` and p95 <= 2 ms, then change the one `strategy` line in `GameService.createGame`; the pin tests will demand it.
- Python static checks: full-package ruff/format/ty are waived per D-013 (22 ruff errors, 1 format file, 1 ty diagnostic, all pre-existing in `q_model.py`/`cli.py`); all files added by this work are clean.
- Candidate follow-ups (not done): retrain the bid model on `split-play-v1` play, lower the exploration rate, larger grid than 400 x 31 (still falling at the edge), play-sequence features.
- Decision log: `DECISIONS.md` (D-001..D-035, D-025 unused). Iteration records: `iterations/01..16`.
