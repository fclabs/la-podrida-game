# Iteration 7: documentation

## Result
The documentation describes the shipped state: `plan-play-v3` seated in `argentina-fidepo`.
Documentation only; no change under `src/`, `tests/`, `scripts/` or to `evaluation/`.

## Criteria (Node 24.24.0, M1 Max)
| Criterion | Result | Command |
|---|---|---|
| Files correct, decisions covered | PASS | review against the code; table below |
| Documented commands run | PASS, with the exceptions below | see "Commands run" |
| `pnpm lint` | PASS with the known warning only | `.vercel/project.json` (untracked, local) |
| `pnpm test` | PASS | 2,798 passed, 4 skipped; 359 s |
| typecheck | PASS | `pnpm typecheck` |

Decisions reflected in the docs: D-001, D-005, D-006, D-007, D-008, D-009, D-010, D-014, D-015.
Internal only: D-002, D-003, D-004, D-011, D-012, D-013.

## Commands run
- `pnpm simulate` with the composites shown in the card-play guide, and with an unknown name.
- `pnpm eval-plays`: whole-table quick run, split-play example, head-to-head example, the gate
  command with `--games 5 --seed-prefix smoke-h2h --workers 8` (25 s), and the four flag errors.
- `pnpm tsx scripts/measure-move-time.ts` (20 games: p95 250.4 ms, max 651.2 ms; the docs quote the
  recorded measurement) and with `--games 0` (exit 2).

Not run: `pnpm smoke` and `pnpm bench-moves` (they require an https URL and no deployment was
touched); long commands that predate this work and did not change (1,000-game evaluations, dataset
generation, the Python pipeline); the 1,000-game gate.

## Found while documenting
- Older text named `tree-bid-v3+plan-play-v1` as seated (stale since the per-count bid models).
- The strategy name lists in the guides lacked `tree-bid-v5` and `tree-bid-v5-hybrid`.
- The documented default `eval-plays` output lacked its `FR-1753` line.

## Decisions
D-016 in `DECISIONS.md`.
