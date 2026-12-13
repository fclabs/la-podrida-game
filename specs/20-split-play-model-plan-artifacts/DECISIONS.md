# DECISIONS (spec 20 split-play-model)

## D-001: `plays` mode filters in the recorder and keeps `step` as the global decision index (Iteration 1)
Context: FR-2002 needs play rows without oracle columns; `bids` mode already filters in `createRecorder`.
Decision: `createRecorder` skips rows whose `decision_type` differs from the mode; `step` still counts every decision, so a play row's `step` equals the global decision index of the game (same convention as `bids`, and the FR-2020 sample key `<game_id>|<hand_index>|<step>` stays stable regardless of record mode).
Rejected: renumbering steps within recorded rows (would make `plays` rows differ from `all` rows for the same game).
Consequences: Iteration 6 sample hash is identical for `all` and `plays` data.

## D-002: Shared `recordsMove(record, id)` for the replay and move-count checks (Iteration 1)
Context: the replay (FR-1213) and check 3 had `bids`-only special cases.
Decision: one helper in `game.ts` decides which move ids a mode records (`bids`: `bid:` prefix; `plays`: the rest); `replayAgainst` and check 3 use it, so `validate` check 7 works for `plays` through the same code.
Rejected: duplicating the ternary per mode.
Consequences: a future mode only extends `recordsMove`, `createRecorder`, `validate` expected counts.

## D-003: Validate expects `n_players * plays` decisions in `plays` mode, and rejects hidden_* via a strict schema (Iteration 1)
Context: `validate` row-count and schema checks were keyed on `bids`.
Decision: `PlayDecisionRowSchema` (strict object, `decision_type: 'play'`) parses rows in `plays` runs; expected count is `n_players * (bids + plays)` with bids = 0 for `plays`.
Rejected: skipping the count check for `plays`.
Consequences: hand-edited extra or missing rows are caught as check 5.

## D-004: GENERATOR_VERSION 3 -> 4 with no SCHEMA_VERSION change (Iteration 1)
Context: FR-2002 requires the generator version to increase by 1; table schemas for `all`/`bids` are unchanged.
Decision: only `GENERATOR_VERSION` becomes 4; `SCHEMA_VERSION` stays 2; existing tests pinning 3 and the refusal tests (generator 2 and 3 now refused) were updated.
Rejected: bumping the schema version (no column changed for existing modes).
Consequences: existing datasets of generator 3 cannot be validated or resumed with this build (expected, FR-2002).

## D-005: One rng-copy rule for the explore policy comparisons (Iteration 2)
Context: VC-2001 names two copy points: the non-explore branch compares against `plan-play-v1` on a copy "taken after that draw", while the 5-10% statistic says "copy taken before the explore draw". A copy before the draw would feed `plan-play-v1` the explore draw's value as its first rng read, so the non-explore branch could never match it.
Decision: both the non-explore equality test and the 5-10% statistic use `plan-play-v1` run on an identical copy of the rng state taken AFTER the single `rng.int(0,99)` draw. The spec text is unchanged (R-034).
Rejected: copy before the draw for the statistic (inconsistent with FR-2001's "that policy's own rng reads follow").
Consequences: in the statistic, a difference arises only from exploration (probability about 10% x (L-1)/L, so 6.7% to 9% for L >= 3); tests build the copy by reseeding a counting stream and skipping the drawn values.

## D-006: Existing pinned policy lists updated (Iteration 2)
Context: `plan-play.test.ts` and `to-bid-composition.test.ts` pinned `PLAY_POLICY_NAMES` to three names; registering the explore policy (FR-2000) changes it.
Decision: both pins now list the four names; no other assertion changed. No golden fixture touched.
Rejected: none.
Consequences: Iteration 9 appends `split-play-v1`, `single-play-v1` to these pins too.

## D-007: Four runs in parallel, 2 workers each, detached via perl setsid (Iteration 3)
Context: machine has 10 cores; plan requires at least 2 free; macOS has no `setsid` binary.
Decision: all four runs start at once with `--workers 2` (8 busy cores), each in its own session via `perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV'` under `nohup`, logs in the datasets dir.
Rejected: default workers (all cores per run, 40 workers contending); sequential runs (longer wall time).
Consequences: runs survive the launching session; resuming uses the same command in the frozen copy (see evaluation/data-recipe.md).
