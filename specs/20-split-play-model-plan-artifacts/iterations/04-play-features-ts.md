# Iteration 4: play features in TypeScript

Commit: see `git log` (message "Add per-card play features (TypeScript) for the split card-play model").

## Criteria
| Criterion | Command | Result |
|---|---|---|
| VC-2005 | `pnpm vitest run tests/unit/players/play-features.test.ts` (test "identical vectors when only hidden cards differ") | PASS |
| VC-2004 (TS half) | same file: hand-built vectors for a lead, a follower with a known void after it, a void follower, a 6-player no-trump lead, plus master and unseen cases | PASS (20 tests) |
| VC-2024 (second half) | same file: `expectTypeOf` parameters `[PlayInput, string]`, exact `keyof PlayInput`, `@ts-expect-error` on a `hidden_hands` field, runtime arity 2 | PASS |
| Build | `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/players/play-features.test.ts` | PASS |
| Layer boundaries | `pnpm vitest run tests/unit/layer-boundaries.test.ts` | PASS (45 tests) |
| Artifacts | CONTEXT.md section 8, DECISIONS D-008..D-011, this file | PASS |

## Files
- Added: `src/players/features/play-features.ts`, `tests/unit/players/play-features.test.ts`, this record.
- Changed: CONTEXT.md, DECISIONS.md. Nothing else.

## Deviations
- `playInputFromView` does not call the tracker (D-009): `PlayInput` has no field for voids, so voids and unseen are derived from the played cards inside the feature code, identically for Python. A test checks agreement with `track` on voids.
- Extra exports beyond the scope: `PLAY_STATE_FEATURE_NAMES`, `PLAY_HAND_FEATURE_NAMES`, `PLAY_CANDIDATE_FEATURE_NAMES` (the group slices of `PLAY_FEATURE_NAMES`).

## Gotchas
- Ordered names (29): State 13, Hand 4, Candidate 12; full list in CONTEXT.md section 8. The state-only baseline is the first 13.
- `playCandidateFeatures` returns Hand + Candidate (16) because `led_suit_in_hand` depends on the candidate when leading.
- The face-up trump card counts as unseen (spec master definition); the tracker excludes it, so do not substitute `track().unseen`.
- Strength compares off-suit cards of different suits by rank (as `to-bid-v1`); `is_lowest_legal`/`is_highest_legal` are 1 on ties (D-010).
- `trick_number` is 0-based (completed tricks) and must satisfy `len(cards_played_this_hand) == trick_number*n + len(current_trick)`; `legal_cards` are card ids, recorded `legal_move_ids` carry a `play:` prefix to strip (D-011). All numbers float64, booleans 0/1.

## For the next iteration
- Iteration 5 mirrors `PLAY_FEATURE_NAMES` name for name in `play_features.py`, rebuilding voids from `cards_played_this_hand` as in D-009 (first leader `(dealer+1) % n`, trick winner by strength leads next, non-follower is void in the led suit), and unseen as 52 cards minus hand minus played.
- A fixture script should call `playInputFromView`-independent `playFeatures` on recorded rows (rows give `trump_card`; `trump_suit` is its last character or null).
- Sampled rows can come from `datagen-split-play` datasets only after validate passes (Iteration 11 for the full data); a few shards may be used earlier read-only if needed.
