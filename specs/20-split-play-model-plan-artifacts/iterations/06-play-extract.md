# Iteration 6: play-extract

Commit: see `git log` (message "Add play-extract: regime, split and sampling for play decisions").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2006 (synthetic + real run) | `cd ml/bid-model && uv run pytest tests/test_play_extract.py` (`test_rules_on_synthetic_run`, `test_whole_games_in_one_split_and_split_sizes` (3,000 games, 80/10/10 within 2 pp), `test_real_run_rules_and_labels` on a run written by `pnpm generate-data ... --record plays`, which also contains a forced follow with `cards_dealt` > 1) | PASS (12 tests) |
| VC-2006 split sizes on real data | `uv run bid-model play-extract --run-id play1-3p --datasets <datagen-split-play/datasets> --out <scratch> --workers 8` | PASS: train/validation/test 79.96 / 10.06 / 9.98 % of 2,816,081 rows |
| VC-2025 | same real-run test: `y` equals `points_by_seat[seat]` of the `hands` row for EVERY extracted row, and for 100 rows at a fixed stride | PASS |
| VC-2023 (extract half) | `test_regime_follows_trump_card_and_label_is_hand_points`, real-run test: `regime == no_trump` iff `trump_card` null | PASS |
| VC-2002-derived (`--record all`) | `test_run_not_recorded_with_plays_is_rejected` (`all`, `bids`, missing): `bid-model: run "r" was recorded with --record all; play-extract needs --record plays`, exit 1, nothing written | PASS (rejected, D-015) |
| Determinism | `test_output_is_deterministic_and_workers_do_not_matter`: byte-identical files for 1 and 2 workers | PASS |
| Full pytest | `cd ml/bid-model && uv run pytest` | PASS (107 passed; was 95) |
| ruff/format/ty on new/touched files | `uv run ruff check`, `uv run ruff format --check`, `uv run ty check` on `src/bid_model/play_extract.py src/bid_model/io.py tests/test_play_extract.py` (cli.py checked separately) | PASS |
| cli.py no new findings | `uv run ruff check|ruff format --check|ty check src/bid_model/cli.py` at HEAD (git archive copy) vs now | PASS: before 1 / 0 / 0, after 1 / 0 / 0 (the one E501 at the `q-train` call, pre-existing) |
| Full-package ruff/format/ty | `uv run ruff check`, `uv run ruff format --check`, `uv run ty check` | WAIVED (D-013): HEAD 22 / 1 file / 1; now 22 / 1 file / 1 (unchanged) |
| Artifacts | CONTEXT.md section 10, DECISIONS D-015..D-017, this file | PASS |

## Throughput (real shards, read-only, one process)
| Run | shard 0 decisions | wall | decisions/s | kept rows (trump + no_trump) | kept rows/s |
|---|---|---|---|---|---|
| play1-3p | 969,000 | 23.6 s | 41k | 152,298 + 129,417 | 11.9k |
| play1-4p | 780,000 | 17.9 s | 43k | 104,548 + 122,714 | 12.7k |
| play1-5p | 600,000 | 12.9 s | 47k | 67,024 + 108,812 | 13.6k |
| play1-6p | 480,000 | 9.6 s | 50k | 44,458 + 96,015 | 14.6k |

Projection, all four runs (40 shards): ~640 s (~11 min) with 1 worker; measured whole `play1-3p` with 8 workers: 71.6 s (includes the sha256 check), so ~3.5 min for all four. Expected kept rows: ~4.6M no_trump, ~2.4M trump (spec floor 1M each: met).

## Files
- Added: `ml/bid-model/src/bid_model/play_extract.py`, `ml/bid-model/tests/test_play_extract.py`, this record.
- Changed: `ml/bid-model/src/bid_model/io.py` (additive: `PLAY_DECISION_COLUMNS`, `read_play_rows`), `ml/bid-model/src/bid_model/cli.py` (subcommand `play-extract`, option `--workers`), CONTEXT.md, DECISIONS.md.

## Deviations
- Extra option `--workers` (default 1), not in the scope line, added for the tens-of-millions volume; output is independent of it.
- `play-extract` prints two summary lines to stdout (counts per regime and per split).

## Gotchas
- `step` is the global decision index (D-001), so the trump sample key is the same for `plays` and `all` runs.
- Trump rows are sampled before any feature is computed; the features cost ~80 us per kept row, reading and JSON parsing ~half the time.
- Synthetic runs from `tests/helpers.write_run` have no `params`; the test file's `make_run` patches `params.record` into the manifest.
- Split shares by row differ from shares by game when few games are used (play1-smoke, 20 games: 80 / 15 / 5 %).

## For the next iteration
- Iteration 7 (`play_model.py`) reads every `*.parquet` of `--features <dir>`; columns and dtypes are in CONTEXT.md section 10. Filter `regime == trump|no_trump` (the `single` model uses both and has `no_trump` among the 13 State features), `split` for train/validation/test, `y` as the target. State-only baseline: the first 13 feature names (`PLAY_FEATURE_NAMES[state_slice()]`).
- Real extraction: `cd ml/bid-model && uv run bid-model play-extract --run-id play1-3p --run-id play1-4p --run-id play1-5p --run-id play1-6p --datasets /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets --out <dir> --workers 8` (Iteration 11 runs it; ~4 min). Run `pnpm generate-data validate` on each run first (frozen copy, see CONTEXT.md section 7).
- Row counts ~4.6M no_trump and ~2.4M trump: well within memory as Float64 (29 columns x 8 B x 7M = 1.6 GB if all loaded at once; load per regime).
