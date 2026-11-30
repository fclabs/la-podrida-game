# Iteration 4: card tracker and sampler

Commit: see the final report. Message: `Spec 17 iteration 4: card tracker and consistent-deal sampler`.

STATUS: COMPLETE.

## Criteria

| Criterion | Command | Result |
|---|---|---|
| VC-1720 (43 unseen, hidden/stock) | `pnpm vitest run tests/unit/players/tracking.test.ts` | PASS |
| VC-1721 (voids, noTrump, mustTrumpWhenVoid off, any-card exception) | same | PASS |
| VC-1722 (dealer known card; dealer is deciding seat; trump already played) | same | PASS |
| VC-1723 (10,000 samples / 200 recorded views; impossible view relaxed) | same | PASS, relaxed 0.001 % measured (1/100,000 over 2,000 views x 50) |
| VC-1724 (determinism; differing rng) | same | PASS |
| Forbidden-API and layer greps | `grep -rnE "Date\|performance\.now\|Math\.random" src/players/tracking`; `grep -rnE "from '.*/(engine\|score\|service)" src/players` | PASS (no output) |
| Gate | `pnpm typecheck && pnpm lint && pnpm test` | PASS |

## Hands off

- `track(view, knowledge): Tracker`; `Tracker`, `Deal` shapes in CONTEXT.md Public interfaces.
- Tests: `recordMidHandViews(count, seed?)` in `tests/unit/support/recorded-views.ts`.
- Relaxed rate: 0.001 % (1 in 100,000), threshold 0.1 %.

## Files

Added: `src/players/tracking/{track,sample,index}.ts`, `tests/unit/players/tracking.test.ts`, `tests/unit/support/recorded-views.ts`, this record.
Changed: `CONTEXT.md`, `DECISIONS.md`.

## Deviations

D-007: no inference when `mustFollowSuit` is false (no preset does this). `buildDeck` lives in `src/domain/decks.ts`, importable by `src/players`.

## Gotchas

- `track` throws (not `sample`) when `playedTricks` is null; callers check first.
- The trump card is always removed from `unseen` when `view.trumpCard` is set, even if no seat holds it as known (e.g. dealer is the deciding seat).
- Constraints live in mutable `voids`/`noTrump` of the tracker, and `sample` reads them at call time.

## For the next iteration

`plan-play-v1` should call `track` once per decision and `sample(rng)` K times; a hand in `Deal.hands` includes the known dealer trump card. Sampled hands exclude the deciding seat's own hand (take it from `view.yourHand`).
