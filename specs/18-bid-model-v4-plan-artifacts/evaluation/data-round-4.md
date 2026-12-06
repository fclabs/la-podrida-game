# Data round 4 evidence (Iteration 8): `q4-3p` .. `q4-6p`

Spec 18 FR-1802, VC-1803, A-1804. Strategy in every seat: `tree-bid-v3-explore+plan-play-v1`; preset `argentina-fidepo` (the generator default, `DEFAULT_PRESET_ID`); 62,500 games, shard size 5,000 (13 shards), `--record bids`. Data dir: `.data/datasets/q4-<n>p/` (git-ignored).

## Provenance

The four runs already existed in `.data/datasets/` when this iteration started (generated on 2026-12-04, generator version 3, schema 2, git commit 9d2c40a with a dirty tree, in the order 3p, 4p, 5p, 6p, one after the other, all cores). They were validated, not regenerated. Every manifest has 13 shards, all `complete`, one commit for all shards.

Command shape (one run per count `n`, `S` = n copies of the strategy name, comma separated; manifests confirm these parameters):

```sh
pnpm generate-data run --run-id q4-${n}p --players $n --games 62500 --shard-size 5000 --record bids --strategies $S
```

## Wall time (manifest `created_at` to last shard `completed_at`, UTC)

| Run | Start | End | Wall time |
|---|---|---|---|
| q4-3p | 2026-12-04 11:24:00 | 2026-12-04 14:04:40 | 2 h 40 min |
| q4-4p | 2026-12-04 14:04:40 | 2026-12-04 16:00:41 | 1 h 56 min |
| q4-5p | 2026-12-04 16:00:41 | 2026-12-04 17:15:21 | 1 h 15 min |
| q4-6p | 2026-12-04 17:15:22 | 2026-12-04 18:09:03 | 54 min |

Total about 6 h 45 min. No run was interrupted or resumed (13 complete shards each, no `.tmp` files).

## Validation (VC-1803)

Command: `pnpm generate-data validate --run-id q4-<n>p`, exit code captured by the shell; validate takes 4-10 min per run (it replays sampled games).

| Run | Exit | `status` line | games | hands rows | decisions rows | validate time |
|---|---|---|---|---|---|---|
| q4-3p | 0 | OK | 62,500 | 2,187,500 | 6,562,500 | 574 s |
| q4-4p | 0 | OK | 62,500 | 1,687,500 | 6,750,000 | 420 s |
| q4-5p | 0 | OK | 62,500 | 1,312,500 | 6,562,500 | 350 s |
| q4-6p | 0 | OK | 62,500 | 1,062,500 | 6,375,000 | 247 s |

Total: 250,000 games, 6,250,000 hands rows, 26,250,000 decisions rows (bid rows of the `bids` record), sizes on disk 271 + 253 + 227 + 208 MB.

## Made-bid rate

Computed over every seat of every hand (`made_by_seat` of the `hands` table; `bids` = hands rows x players); the validate report prints the same figure rounded:

| Run | bids | made | rate | validate |
|---|---|---|---|---|
| q4-3p | 6,562,500 | 2,958,124 | 45.08 % | 45.1 % |
| q4-4p | 6,750,000 | 3,549,487 | 52.58 % | 52.6 % |
| q4-5p | 6,562,500 | 3,806,537 | 58.00 % | 58.0 % |
| q4-6p | 6,375,000 | 3,961,925 | 62.15 % | 62.1 % |

All four lie in 30-80 %. Command: `gzip -dc .data/datasets/q4-<n>p/shards/*.hands.jsonl.gz | node` (count `true` in `made_by_seat`).

## Determinism check

The seed of a game is `<run-id>-<shard>-<game>`, so the check must reuse the run id and a different `--out` (a run id `q4-check` would change every seed and byte). Command (n = 6):

```sh
pnpm generate-data run --run-id q4-6p --players 6 --games 5000 --shard-size 5000 --record bids \
  --strategies <6 copies> --out <scratch dir>
```

Wall time 24 min 49 s (while a validate ran in parallel). Shard 0 SHA-256, rerun against the original (`shasum -a 256` and manifest agree):

| File | SHA-256 (rerun = original) |
|---|---|
| games | 3ea37e6574e77ed0bcceb210b5a0ef33e28ec92c00901d260911c723b70e34d5 |
| hands | 33a9b36eb38912f2cee7d8131cc69fdd429bd7f60f19311e0c6400402f4b5f9d |
| decisions | c6ed8b12b0f18a0fe46464d77fd753f8d8e82b77d5e1a14bcf5a29a21961abb0 |

Identical for all three tables. The scratch output is outside the repository.
