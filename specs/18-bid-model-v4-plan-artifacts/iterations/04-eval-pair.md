# Iteration 4: `eval-bids-q` pair mode and gate verdict

## Criteria results
- PASS: VC-1814 `pnpm vitest run tests/unit/scripts/eval-bids-q.test.ts`: identical `tree-bid-v3` vs `tree-bid-v3`, 2 games, prefix `a`, all four counts print both made-bid rates, points diff + interval (all four contain 0), final line `gate: not met (failing: 3p, 4p, 5p, 6p)`; `--players 4` prints `gate: not evaluated (partial run)`.
- PASS: VC-1815 same test file: two runs byte-identical (same command twice).
- PASS: VC-1818 same file: stub with `playPolicy: 'plan-play-v2'` composed as `stub+plan-play-v1` prints `play-policy mismatch: model plan-play-v2, composite plan-play-v1` and `gate: not met (play-policy mismatch)` (with `--players 3`, i.e. partial: mismatch wins). A matching stub prints no mismatch line.
- PASS: VC-1823 first half: output of `pnpm eval-bids-q --model src/players/models/bid-q-v3.json --players 3 --games 4 --seed-prefix reg` captured BEFORE the refactor, diffed identical after, and kept as a literal in the test. Unknown name: `eval-bids-q: unknown strategy nope`, exit 1, empty stdout (tested for baseline and for a bad composite).
- PASS: `pnpm vitest run tests/unit/scripts` 9 files / 121 tests; `pnpm typecheck`; `pnpm lint`.
- PASS: artifacts: CONTEXT.md, DECISIONS.md D-003, this record.

## Commit
SHA: see `git log` (`Spec 18: eval-bids-q paired gate`).

## Files
Changed: `scripts/eval-bids-q.ts`, `src/players/player.ts` (optional `playPolicy`), CONTEXT.md, DECISIONS.md. Added: `tests/unit/scripts/eval-bids-q.test.ts`, this record. No package.json change.

## Deviations
- `--baseline` without `--candidate` (or vice versa) is a usage error (not specified by the plan).
- Per-count line `<n>p: pass|fail` added before the gate line (cell verdict, helps reading).
- Old `mixed` identified groups by strategy object, which broke for identical strategies (all seats landed in group A, group B empty); now by seat index. Legacy output unchanged.
- The "interval contains 0" check for identical strategies is statistical: with 2 games, prefix `eval-q` gave 3p an interval above 0 (a seat-position effect on odd tables); the test pins prefix `a`, where all four contain 0.

## Gotchas
- The script now runs `runCli` only when it is the entry point (`import.meta.url` check), like eval-plays.
- A real 2000-game gate run is slow; Iteration 10 runs it, not this iteration.

## For the next iteration
- Iteration 5: set `readonly playPolicy` on the `tree-bid-v4` strategy object from the model's `play_policy`; do not touch the registry composition, the gate reads the bid part separately (D-003). Registry registration happens in Iteration 9.
- Gate command: `pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1 --games 2000`.
