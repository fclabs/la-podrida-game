# Iteration 11: Documentation and final verification

Commit: see the orchestrator report. Gate: typecheck, lint, test (153 files, 2,422 tests), test:sim (3,605), Python gate (44 passed), BID_MODEL_E2E (1 passed) all PASS. Message: `Phase 15 (11/11): bid model documentation`.

STATUS: COMPLETE. Documentation only (plus the artifacts). No source, test or config file changed.

## Docs written

- `docs/bid-model.md` (new): what the AI does when it bids, where the model came from (heuristic strategies, dataset, extract/train/export), results (prediction quality, playing strength, cost), tasks with commands (check, generate, extract/train/export, ship a new version, where files live), limits, troubleshooting.
- `docs/development.md`: new section 22 (layout, commands, invariants, tests, seat strategy, gates); new 19.12 (`--record bids`); edits to section 2 (layout), 12 (strategy table, registry names, notes), 15 (seats), 19 (intro, `play_mode`, `--record`, validate output, versions 2/3, manifest, limitations), 21 (new limits).
- `docs/architecture.md`: project layout (strategies, features, models, new scripts, `ml/`) and a paragraph on the bid AI and the offline pipeline.
- `docs/implementation.md`: Phase 4/7 notes and an "After launch" section.
- `docs/design.md`: goals line, registry names, new 8.3b (the three strategies), createGame seats.
- `docs/__future__/data-generation.md`: status line, registry row, phase 3 row, non-goals note.
- `README.md`: `pnpm eval-bids` row, bid model link, optional `uv` prerequisite (prettier applied).

## Commands run to verify the docs (all worked)

Toy scale in the scratchpad and in `.data/` (removed afterwards): `pnpm generate-data run --run-id toy ... --record bids` (9.7 s, `status: OK`, `record: bids` on validate), `uv run bid-model extract|train --smoke|export --smoke` (train ratio 0.597, export self-check 2,041 rows OK), `pnpm eval-bids --players 5 --games 20 --model <toy>` and `--games 20 --players 3`, `pnpm eval-bids --players 5 --games 200 --seed-prefix docs` (the output in `bid-model.md` 4.1 is that real output), the error forms (`--players 7`, missing `--model`: rc 1), `uv run bid-model --help` and the three subcommand helps. Not rerun: the full generation, the 48-minute evaluation, the real-scale `train`/`extract` (numbers come from Iterations 8-10).

## DECISIONS.md coverage

Reflected in docs: D-001 (win/lose rule, bid-model 2.1), D-004 (19.4), D-005 (19.12), D-006/D-014 (22.1, `.prettierignore`), D-008 (22.3), D-009 (bid-model 2.3), D-011 (22.2), D-012 (22.3), D-013 (bid-model 2.3 baselines), D-015 (22.3), D-017 (22.4, 21), D-018 (22.2), D-019 (22.1), D-020 (22.4, 22.6). Judged internal: D-002, D-003, D-007, D-010, D-016.

## Deviations

- Plan said development.md section 21 edits only "where the feature invalidates them"; I also added new limitations there. The record asks for edits to 19/21, which this satisfies.
- Docs sections 12 and 15 of development.md and design.md section 8.3/9 were also updated because they stated the AI is only `random`.
- The doc section numbering uses 8.3b in design.md and 22.x in development.md rather than renumbering existing sections.

## Gotchas

- `export` without `--fixture` writes `tests/fixtures/bid-tree-predictions.json` (the committed real fixture): every toy command in the docs passes `--fixture` explicitly.
- `docs/` is prettier-ignored; `README.md` is not (ran `prettier --write README.md`).

## For the next iteration

None (final). A new model is `bid-tree-v2`; see `docs/bid-model.md` section 4.4.
