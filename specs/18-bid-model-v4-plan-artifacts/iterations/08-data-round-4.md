# Iteration 8: Dataset round 4 (`q4-3p` .. `q4-6p`)

## Criteria results
- PASS VC-1803 validate: `pnpm generate-data validate --run-id q4-3p` (and 4p, 5p, 6p) exit 0, status OK, 62,500 games each (574 / 420 / 350 / 247 s).
- PASS VC-1803 determinism: `pnpm generate-data run --run-id q4-6p --players 6 --games 5000 --shard-size 5000 --record bids --strategies <6 copies> --out <scratch>`; shard 0 games/hands/decisions SHA-256 equal to the original run (values in `evaluation/data-round-4.md`), checked with `shasum -a 256` and the manifests.
- PASS VC-1803 made-bid rate: 45.08 / 52.58 / 58.00 / 62.15 % (3 / 4 / 5 / 6 players), all in 30-80 %.
- PASS `evaluation/data-round-4.md` has commands, wall times, row counts, made-bid rates.
- PASS `pnpm typecheck`, `pnpm lint`; `git status`: only the artifacts directory changed (plus the pre-existing untracked specs/19 file, not committed).
- PASS artifacts: CONTEXT.md, this record; DECISIONS.md unchanged (no decision).

## Commit
SHA: see `git log` (`Spec 18: dataset round 4 evidence`).

## Files
Added: `specs/18-bid-model-v4-plan-artifacts/evaluation/data-round-4.md`, this record. Changed: `CONTEXT.md`. No source change.

## Deviations
- The four runs were not generated in this iteration: they were already complete in `.data/datasets/` (made 2026-12-04 on commit 9d2c40a, dirty tree, 13 complete shards each, manifest parameters match the spec). They were validated and measured instead; wall times come from the manifests. Nothing was interrupted or resumed.
- Determinism check used `--run-id q4-6p` with a different `--out` instead of `--run-id q4-check`: the game seed includes the run id, so another id gives different bytes by construction. It covers 5,000 games (shard 0) of the 6-player run.
- The generator accepted the composite name with the explore strategy (no stop condition hit).

## Gotchas
- `gzip -dc`, not `zcat`, on macOS (zcat wants `.Z`).
- `validate` replays sampled games: 4-10 min per run; the commands above print `validate: <id> status: OK` and exit 0.
- In zsh `PIPESTATUS` is `pipestatus`; capture exit codes without a pipe.

## For the next iteration
- Run ids `q4-3p`, `q4-4p`, `q4-5p`, `q4-6p`; data dir `.data/datasets/` (default `--out`, so `q4-extract --run-id q4-3p ...` finds them).
- Rows (decisions = bid rows): 6,562,500 / 6,750,000 / 6,562,500 / 6,375,000 = 26,250,000; games 250,000.
- Generation wall time per run (for the training budget): 2 h 40 min, 1 h 56 min, 1 h 15 min, 54 min.
- Made-bid rate of the data: 45.1 / 52.6 / 58.0 / 62.1 %.
