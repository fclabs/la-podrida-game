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
