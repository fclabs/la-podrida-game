# Iteration 10: documentation and final verification

Commit: see the final report. Message: `Spec 17 iteration 10: card-play model documentation and final verification`.

STATUS: COMPLETE. No `src/`, `scripts/` or test file changed.

## Documents

New: `docs/card-play-model.md` (overview, usage, architecture and rationale, results, seating and release order, tests, limitations, troubleshooting). Updated: `docs/architecture.md` (layout, card-play AI paragraph), `docs/development.md` (§12 module map, `pnpm simulate --strategy`, §12.5 sim suite size and time, new §12.9 `pnpm eval-plays`, §15 and §22 seating text), `docs/deployment.md` (release-order paragraph after the rollback limit), `docs/bid-model.md` (cross-links, seating, play limit), `README.md` (commands table, docs list, intro). README was reformatted with Prettier (table width).

## Criteria

| Criterion | Command | Result |
|---|---|---|
| docs file exists, no machinery words | `grep -niE "iteration\|specs/17\|plan-artifacts\|VC-17\|FR-17\|BR-17" docs/card-play-model.md` | PASS (empty); the same grep over the added lines of the other docs: empty |
| DECISIONS mapped | table below | PASS |
| Commands run | list below | PASS |
| `pnpm typecheck && pnpm lint && pnpm test` | `pnpm typecheck`, `pnpm lint`, `pnpm test` | PASS (165 files passed, 2 skipped; 2,584 tests passed, 33 skipped; 363 s) |
| `grep -rn "D-?" DECISIONS.md` | empty; `ls iterations` shows 01..10 | PASS |
| `pnpm test:sim` | not run: no `src/` change since Iteration 8 | N/A |

## DECISIONS mapping

| Entry | Where |
|---|---|
| D-001 copy of plays | card-play-model §3.1 |
| D-002 round-trip by content | internal (test detail) |
| D-003 knowledge in every phase for AI seats | §3.2 |
| D-004 synthetic one-seat hand for `legalPlays` | §3.2 |
| D-005 composite throws without knowledge | §3.5, §8 |
| D-006 composites cached per name | development §12.1 (registry row) |
| D-007 no inference when following suit is optional | §3.3 |
| D-008 rollout seat order and bookkeeping | §3.4 |
| D-009 strict `>` ties, first move | §3.4 |
| D-010 `scoreCandidatesWith` test hook | internal (listed only in tests table) |
| D-011 sample sd, shared with eval-bids | §2.2; development §12.9 |
| D-012 output format and masking | §2.2 |
| D-013 `ROLLOUT_WORK` 600 | §3.6, §4.3 |

## Commands run (all worked)

- `pnpm eval-plays --players 3 --games 20 --seed-prefix doc` (22 s, both preset tables, `gate: not evaluated (partial run)`)
- `pnpm eval-plays --preset spain-ludoteka --players 4 --games 10`
- `pnpm eval-plays --players 7` -> `eval-plays: --players must be a decimal integer from 3 to 6`, exit 1
- `pnpm simulate --games 5 --strategy tree-bid-v1+plan-play-v1` (3.6 s)
- `pnpm simulate --games 5 --strategy random+plan-play-v1 --preset spain-ludoteka`
- `pnpm simulate --games 5 --strategy nope` -> one stderr line, exit 1

## Follow-ups

1. **Release ordering (BR-1707)**: the seating commit (Iteration 9) must ship in a release AFTER the one with `playedTricks` (Iteration 1). Documented in `docs/deployment.md` and `docs/card-play-model.md` §5.1. Tell the operator.
2. **Deferred review items R-019..R-027** (`specs/17-card-play-model.review.md`): composition helper, FR-1753 rationale, rollout injection detail (done by `scoreCandidatesWith`), stock capacity, sample vs population sd (decided: sample, D-011), "no suit led when leading", `scoreCandidates` single-move/null history (defined by Iteration 5), `--strategy` observability and empty value, game-level perturbation test. None blocks.
3. **ROLLOUT_WORK finding**: the limit is the simulate-cost ratio (NFR-1701), not decision time; K sits near its floor of 8; a stronger policy needs a cheaper rollout or a relaxed ratio: new spec, `plan-play-v2`.
4. **`pnpm test:sim` takes about 10 min locally**, equal to the 10-minute CI budget written in `docs/development.md` §12.5; consider a lower `SIM_SEEDS` in CI or a higher budget.
5. The "Unknown AI strategy" message lists only plain names, not the `<bid>+<play>` form.
