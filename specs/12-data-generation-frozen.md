# Frozen: Spec 12 — Self-play data generation (recorder, shards, resume)

Source: specs/12-data-generation.md (plan + build record: specs/12-data-generation-plan.md, specs/12-data-generation-plan-artifacts/; review: specs/12-data-generation.review.md)
Status: SHIPPED
Frozen: 2026-11-28
PR / commit: https://github.com/fclabs/la-podrida-game/pull/18 — merge commit 6dcee50

## Purpose
The project's only AI is `random`, and nothing records what AI players decide. A later step will train a better AI, and it needs a large dataset of decisions with the state they were taken in and how each hand and game turned out. This spec delivers an offline generator, `pnpm generate-data`, that plays many seeded all-AI games, records every bid and card play as a row with its player view, its oracle (hidden) state and its outcome labels, writes the rows as gzip-compressed JSONL shards, and can be killed and resumed. It also delivers a `validate` command that checks a dataset and prints a distribution report. The first target is a 100,000-game, 5-player `argentina-fidepo` dataset played by five `random` seats. The people who benefit are the developers who will build the heuristic strategy and the training pipeline in later specs.

## What it does
- **Command line.** `run` plays `--games` games and writes `<out>/<run_id>/`. An invalid command line prints one `generate-data: <problem>` line to stderr, exits 1, and writes nothing. Run ids must match `^[a-z0-9]+(-[a-z0-9]+)*$`, be at most 64 characters, and not start with `eval` (BR-1209). Defaults: `argentina-fidepo`, the preset's minimum players, 1000 games, shard size 1000, `random` for every seat, `os.availableParallelism()` workers, `--replay-every 100`, `--out .data/datasets`.
- **Seeds.** Game `i` of shard `s` in run `R` has seed and `game_id` `R-s-i`, and seats `ai-<k>` with `SeatInfo.strategy` set. There are `ceil(G / S)` shards; only the last may be short.
- **Recording.** Strategy wrappers around `createAiPlayer` capture the view, legal moves and chosen move. The row is completed in `runAiLoop`'s `onTransition`. Each AI decision gives exactly one `decisions` row, in play order, with `step` counting from 0.
  - View columns come from the `PlayerView` the strategy received, not recomputed. `cards_played_this_hand` and `trick_number` are built from observed `card-played` and `trick-won` events and are public.
  - `hidden_hands` and `hidden_stock_left` are read from the state before the move.
  - `policy_probs` is `null` and `explore` is `false`.
  - Outcome labels are filled from `evaluate(state)` and the trick winners at `game-over`, and only then are the game's `games`, `hands` and `decisions` rows written.
- **Per-game checks.** A game fails unless it ended in `game-over`, its hand count equals `handPlan.length`, its `decisions` row count equals the moves `runAiLoop` applied, tricks sum to `cards_dealt` per hand, and `bid`, `tricks_won`, `made` and `points` equal `evaluate`'s. Every `replay_every`-th game (index 0, 100, …) is replayed without recording; every chosen move and final total must match.
- **Shards.** Each shard has three files in `<out>/<run_id>/shards/`, written as `.tmp` then renamed; a shard is `complete` in the manifest only after the three renames. The manifest is written atomically by the main thread only, before any shard starts and after each shard completes or fails. At most `--workers` workers run, each taking the next shard from a shared queue.
- **Failure.** A failing game stops its shard at that game. The main thread deletes all of that shard's files after its worker stops, then marks the shard `failed` with `error = { seed | null, message }`. The other shards continue and the run exits 1 with the failed count in the summary.
- **Resume.** Running `run` again with the same `--run-id` re-runs shards that are not `complete`, plus `complete` shards whose file is missing or whose size or SHA-256 differs from the manifest. It never rewrites the other shards. It compares `preset`, `players`, `games`, `shard-size`, `strategies`, `replay-every`, `schema_version` and `generator_version` with the manifest, an omitted option counting as its default, and on the first difference prints `generate-data: run "<id>" has a different <name>` and exits 1 with no change. `--workers` and `--out` are not compared. A non-empty run directory without a manifest is refused. Leftover `.tmp` files are deleted at start.
- **Validate.** `validate` checks the manifest schema, every `complete` shard's files (size, SHA-256, row counts), every row against its schema, the game/hand/decision joins, rows per game `n_players × (n_hands + Σ handPlan)`, the per-hand label checks, and the replay check. It then prints the distribution report. A run with any `pending` or `failed` shard validates its complete shards, prints `status: INCOMPLETE` and exits 1. A missing run prints `generate-data: no run "<id>" in <out>` and exits 1.
- **Business rules.**
  - Recording only observes: it never changes a decision, draws from an RNG or alters state (BR-1201).
  - A column is oracle data if and only if its name starts with `hidden_` (BR-1202).
  - The generator is local only and imports nothing from `src/storage`, `src/state` or `game-service`; the data is synthetic (BR-1203).
  - Code is under `scripts/` and `scripts/datagen/`, tests under `tests/unit/datagen/` with 120 s timeouts on process-spawning tests, and nothing under `src/` or `app/` changes or imports from `scripts/` (BR-1204).
  - Rows are deterministic for fixed `(preset, players, strategies, seed)`, with no wall-clock or host data (BR-1205).
  - Only the main thread writes `manifest.json`, and `worker.ts` never mentions it (BR-1206).
  - Datasets are git-ignored under `.data/` (BR-1207).
  - Cards and moves use engine string ids, and per-seat arrays have length `n_players` indexed by seat (BR-1208).
  - A run id starting with `eval` is rejected (BR-1209).
  - `random`, `pnpm simulate` and spec 04's tests are unchanged (BR-1210).
  - The only test seam is the `GENERATE_DATA_TEST_HOOKS` module, read by workers only; when unset, output is identical to a build without it (BR-1211).

## Public interfaces / data

### Command line

```
pnpm generate-data run --run-id <id> [--preset <id>] [--players <n>] [--games <n>] [--shard-size <n>]
                       [--strategies <s0,s1,…>] [--workers <n>] [--replay-every <n>] [--out <dir>]
pnpm generate-data validate --run-id <id> [--out <dir>]
```

`package.json` gets the script `"generate-data": "tsx scripts/generate-data.ts"`. Constants in code: `SCHEMA_VERSION = 1`, `GENERATOR_VERSION = 1`. Exit codes: 0 success; 1 usage error, failed shard, or failed validation.

### Run directory

```
<out>/<run_id>/manifest.json
<out>/<run_id>/shards/shard-<NNNNN>.{games,hands,decisions}.jsonl.gz
```

Each file is UTF-8 JSONL (one JSON object per line, keys in the order below, no trailing spaces) compressed with gzip. Rows are validated against Zod schemas defined once in `scripts/datagen/`, like the persisted game documents.

### Format choices

- JSONL + gzip first, as in the proposal's §6: no new dependency, readable, and the schema is still settling; Parquet is a later spec.
- gzip uses `node:zlib` at its default level; SHA-256 uses `node:crypto`. Nothing is added to `package.json`.
- Zod and tsx are already pinned in `package.json`; Node is the `engines` range (`>=24 <25`).
- Design note (not a requirement): a worker should write each game's rows to its shard's temporary files as the game finishes, so memory does not grow with the shard size. How and when the writes are flushed is the implementer's choice.

### Test hooks

If the environment variable `GENERATE_DATA_TEST_HOOKS` holds a module path, each worker imports that module once at start and uses the optional functions of its default export. A missing function means "no hook". The main thread does not read the variable.

| Hook | Effect |
|---|---|
| `runAiLoop(real) => fn` | Replaces the `runAiLoop` used to play a game (it may return a different state or throw). |
| `replayRunAiLoop(real) => fn` | Replaces the `runAiLoop` used by the replay check only. |
| `transformRows({ games, hands, decisions }) => rows` | Called per game after labels are filled and before the checks of FR-1212; may change or drop rows. |
| `onShard({ shard, phase }) => void` | Called with `phase` `"start"` or `"end"` around a shard; may throw or call `process.exit`. |

### `manifest.json`

| Field | Type / notes |
|---|---|
| `schema_version`, `generator_version` | integers |
| `run_id` | string |
| `params` | `{ preset, players, games, shard_size, strategies: string[], replay_every }` |
| `created_at` | ISO-8601 UTC, set when the run is first created |
| `shards[]` | one per shard, in order: `shard`, `games` (count), `status` (`pending` \| `complete` \| `failed`), and for `complete`: `git_commit` (`git rev-parse HEAD` of the process that wrote it, `"unknown"` if unavailable), `git_dirty` (bool), `completed_at`, `files.{games,hands,decisions}` = `{ path, bytes, sha256, rows }`; for `failed`: `error` = `{ seed: string \| null, message }` |

### `games` row

`game_id`, `run_id`, `shard`, `seed`, `preset`, `n_players`, `n_hands`, `strategy_by_seat` (string[]), `final_total_by_seat` (int[]), `final_place_by_seat` (int[], from `evaluate(state).ranking`), `generator_version`.

### `hands` row

`game_id`, `hand_index`, `cards_dealt` (cards each seat was dealt), `dealer`, `trump_card` (card id), `trump_in_dealer_hand` (bool), `bid_by_seat`, `tricks_won_by_seat`, `made_by_seat` (bool[]), `points_by_seat` (all arrays of length `n_players`).

### `decisions` row

| Group | Columns |
|---|---|
| Keys | `game_id`, `hand_index`, `step`, `seat`, `decision_type` (`"bid"` \| `"play"`) |
| Player view | `cards_dealt` (int); `dealer` (int); `trump_card` (card id or `null` when the view has none); `trump_in_dealer_hand` (bool); `your_hand` (card ids, in the view's order); `bids_so_far` (per seat, `null` if the seat has not bid); `tricks_won_so_far` (per seat); `current_trick` (`[{seat, card}]` in play order, empty while bidding); `cards_played_this_hand` (card ids of every card played earlier in this hand, in play order, including the current trick); `score_totals` (per seat, from the view's scoreboard); `trick_number` (number of tricks already completed in this hand, 0 while bidding) |
| Action | `legal_move_ids` (string[]), `chosen_move_id`, `chosen_index` |
| Policy | `strategy` (string), `policy_probs` (`null` in this spec), `explore` (bool, `false` in this spec) |
| Oracle | `hidden_hands` (per seat, that seat's remaining card ids at decision time, before the move, including the acting seat), `hidden_stock_left` (card ids of the game's deck that are in no seat's dealt hand for this hand and are not the trump card, in the order of `buildDeck(rules.deck, n_players)`) |
| Outcome labels | `hand_bid`, `hand_tricks_won`, `hand_made` (bool), `hand_points` (all for `seat` in this hand); `won_this_trick` (bool for `play` rows: whether `seat` won the trick its card was played into; `null` for `bid` rows); `final_place`, `final_total` (for `seat`, at game over) |

Expected rows per game: `n_players × (n_hands + Σ handPlan)`; for argentina-fidepo with 5 players the proposal measured about 635 (85 bids + 550 plays).

### Run summary (stdout of `run`)

```
run: <run_id>  preset: <preset>  players: <n>  games: <G>  shards: <K>
shards: <c> complete (<k> skipped, <f> failed)
rows: games <n>  hands <n>  decisions <n>
size: <x.y> MB  duration: <x.y> s
```

Counts are plain integers. `rows` and `size` cover all `complete` shards, including skipped ones (read from the manifest). `size` is the total bytes of those shards' files divided by 1,000,000, one decimal. `skipped` = shards left untouched by FR-1218. Labels and order are fixed.

### Distribution report (stdout of `validate`)

```
validate: <run_id>  status: <OK | INCOMPLETE>
games: <n>  hands: <n>  decisions: <n>
decisions per game: mean <x.y>  min <n>  max <n>
made-bid rate: <x.y>%
average final total by seat: 0: <x.y>  1: <x.y>  …
average final total by strategy: <name>: <x.y>  …
bid histogram, <cards_dealt>: 0:<n> 1:<n> …      (one line per distinct cards_dealt, ascending)
```

`made-bid rate` = made bids ÷ bids over all hands and seats. A histogram line counts bids by value across the `hands` table (values 0 … `cards_dealt`, zero counts shown). Averages have one decimal and never print `-0.0`. Labels and order are fixed.

## Key decisions
- **`scripts/datagen/`, not `src/datagen/`.** `fs` and `worker_threads` are outside the layer matrix of spec 00, so the frozen lint configuration and `src/` stay unchanged (BR-1204).
- **Rows are deterministic, so `git_commit` and `created_at` live in the manifest, not the `games` row.** Rerunning a shard gives identical rows (BR-1205).
- **`cards_in_hand` from the proposal is named `cards_dealt`.** It is the hand size at the deal, not a count at decision time.
- **The proposal's `shard` and `merge` subcommands are dropped.** `run` creates shards, and resume covers re-running one.
- **Oracle columns are marked by the `hidden_` prefix only.** A deployable model may use only what `choose` can see. The training side must never take `hidden_*` as features (BR-1202).
- **Recording wraps strategies and reads `onTransition`.** Nothing in `runAiLoop` or the strategies changes, so a recorded game ends in the same state as an unrecorded one (BR-1201).
- **Resume is hash-checked and guarded.** Parameters are compared with omitted options counted as defaults, so a default change cannot silently mix two datasets.
- **The failure cleanup is done by the main thread.** A failed shard leaves no files, so a dataset directory never holds a partial shard.
- **A test-hook module, read only by workers, replaces stubs.** Games run inside `worker_threads`, where stubs set in the test process cannot reach; the real pool stays under test.
- **`validate` re-scores each hand with `scoreHand` and runs the replay check.** It does not trust the labels written by the generator.
- **JSONL + gzip first, Parquet later.** No new dependency, and the schema is still settling.
- **Seeds are `<run_id>-<shard>-<index>`, and `eval*` run ids are rejected.** The `eval-*` seed prefix stays reserved for evaluation.

## Known limits (still true at freeze)
- **Measured on the 10-core macOS reference machine.** The full run took 650 s and 2,617.9 MB, against limits of 30 min and 8,000 MB.

  | Run | Decisions/game | Bytes/game | ms/game |
  |---|---|---|---|
  | 5 players, `argentina-fidepo`, 100,000 games | 635 | 26,179 | 44.0 |
  | 3 players, 1,000 games | 981 | 41,942 | 72.1 |

  - In the 1,000-game measurement run, the 3-player generator used 72.6 ms/game against 55.5 for `pnpm simulate` (ratio about 1.31, limit 3×); 5-player `pnpm simulate` is 33.0 ms/game.
  - Full-run figures: 1,700,000 hands and 63,500,000 decisions. The made-bid rate under `random` is 14.5%.
- Only `random` exists, so `policy_probs` is `null` and `explore` is `false` in every row.
- Seats are fixed per game, so seat-position bias is read by seat index. Random seating belongs to the mixed-table spec.
- An unparsable `manifest.json` makes `run` crash with a stack trace; the spec is silent here (`docs/development.md` §19.11).
- SIGINT and SIGTERM are not handled; a killed run is recovered by resume.
- Hashes in a manifest are comparable within one Node/zlib version only; across environments, compare decompressed contents.
- Node is v26 locally while `engines` says `>=24 <25`, so pnpm warns.
- Tests that play many games need explicit 120 s timeouts, because vitest's default 5 s fails under CPU contention.
- Datasets are never committed. The first dataset, `s0-full`, is only on the developer's disk under `.data/datasets/`.

## Deliberately excluded
- The `heuristic-v1` strategy and `AIStrategy.explain?()`; mixed tables, seat shuffling, exploration noise, model strategies and the self-play loop (proposal phases 3, 4, 6).
- Parquet output, a training-side loader, Monte Carlo rollout labels, bucket sync and any network access.
- The evaluation harness, a `--strategies` option on `pnpm simulate`, and any change to `src/`, `app/` or `random`.
