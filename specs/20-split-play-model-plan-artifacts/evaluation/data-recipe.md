# Data recipe and launch record (spec 20, Iteration 3)

Datasets complete only when all four `validate` calls below pass. Not complete at the time of writing.

- Frozen source copy (Iteration 2 commit ce250f5, `git archive HEAD | tar -x`): `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src/` (`pnpm install --frozen-lockfile` done)
- Datasets dir: `/Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/` (`<run-id>/manifest.json`, `<run-id>/shards/`)
- Logs: `<datasets dir>/play1-<n>p.log` (stdout/stderr of each run)
- Run ids: `play1-3p`, `play1-4p`, `play1-5p`, `play1-6p` (plus `play1-smoke`, 20 games, 3 players, kept for reference)
- Machine: 10 cores. `--workers 2` per run (4 runs x 2 = 8 workers, 2 cores free).
- Launch time: 2026-12-13 13:09:33 -03 (16:09:33Z)
- Strategy per seat: `tree-bid-v3+plan-play-v1-explore` (n copies)

## Smoke (VC-2003 start)

```
cd /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src
S=tree-bid-v3+plan-play-v1-explore
pnpm generate-data run --run-id play1-smoke --players 3 --games 20 --shard-size 10 --record plays --strategies $S,$S,$S --out /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets
pnpm generate-data validate --run-id play1-smoke --out /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets
```
Result: 20 games, 700 hands, 19,380 decision rows; `status: OK`, `record: plays`, `made-bid rate: 48.6%`.

## Full runs (exact commands; run from the frozen src dir)

Launched with `nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' <command> > <log> 2>&1 < /dev/null &` (macOS has no `setsid` binary; each run is its own session). Launcher loop (n = 3, 4, 5, 6; strategies = n copies of S joined with commas):

```
cd /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src
pnpm generate-data run --run-id play1-${n}p --players $n --games 10000 --shard-size 1000 \
  --record plays --workers 2 --strategies <n copies of tree-bid-v3+plan-play-v1-explore> \
  --out /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets
```

| Run | pnpm PID (session/pgid leader) | log |
|---|---|---|
| play1-3p | 64854 | datasets/play1-3p.log |
| play1-4p | 64857 | datasets/play1-4p.log |
| play1-5p | 64860 | datasets/play1-5p.log |
| play1-6p | 64865 | datasets/play1-6p.log |

Child tsx/node PIDs differ; to check: `ps -axo pid,command | grep "generate-data run"`.

## Check progress

```
ls /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/play1-3p/shards | wc -l   # 3 files per shard
tail -3 /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/play1-3p.log
cd /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src
pnpm generate-data validate --run-id play1-3p --out /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets
```
Done = 10 shards per run and `status: OK`, `record: plays`, made-bid rate 30-70 % for all four runs (FR-2003).

## Resume (if a run died, e.g. after a reboot)

Same command and same run id; completed shards are skipped. Run from the frozen src dir, never from the live tree:
```
cd /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/src
S=tree-bid-v3+plan-play-v1-explore
nohup pnpm generate-data run --run-id play1-3p --players 3 --games 10000 --shard-size 1000 --record plays --workers 2 --strategies $S,$S,$S --out /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets >> /Users/fede/orca/workspaces/la-podrida-game/datagen-split-play/datasets/play1-3p.log 2>&1 &
```

## Progress log
- 2026-12-13 13:22 -03 (13 min after launch): completed shards (decisions files) 3p: 1, 4p: 2, 5p: 3, 6p: 5; the other in-flight shards growing as `.tmp`. Two shards run in parallel per run; 3p was the slowest at about 13 min per shard pair-start. Rough estimate: 1-1.5 h for all four runs at this load (not measured to completion).
