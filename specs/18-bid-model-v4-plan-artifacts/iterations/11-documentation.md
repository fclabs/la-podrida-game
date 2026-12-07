# Iteration 11: documentation of `tree-bid-v4` (negative result)

Commit: see `git log` ("Spec 18: document tree-bid-v4"). Operator-approved adaptation: the gate was NOT met, so the docs describe `tree-bid-v4` as built and registered but not seated; the seated composite string is unchanged.

## Criteria
- PASS `git diff --stat`: docs/architecture.md, docs/bid-model.md (+127 lines, new section 9), docs/card-play-model.md, docs/design.md, docs/development.md, src/players/README.md (+ artifacts). README.md, docs/deployment.md, docs/implementation.md unchanged (no registered-strategy-name list there; deployment mentions only the old seated string, which stays).
- PASS (with a note) `grep -rn "18-bid-model-v4\|plan-artifacts\|VC-18" docs README.md src/players/README.md`: no spec 18 reference. It still prints 3 pre-existing lines (bid-model.md section 8.1 and 8.4, card-play-model.md 4.4) that cite `specs/17-card-play-model-plan-artifacts/...`; they are older text outside this scope and match only the substring `plan-artifacts`. `git diff | grep '^+'` for `plan-artifacts|18-bid|VC-|iteration|FR-` finds nothing new (two false hits on "iterations" of boosting).
- PASS Every DECISIONS entry reflected: see D-008 consequences (D-001 name parameter is internal).
- PASS commands, each run this iteration: `uv run bid-model q4-extract --help`, `q4-train --help`, `q4-export --help` (grammar and options match section 9.3); `pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1 --players 3 --games 4` (prints per-count lines and `gate: not evaluated (partial run)`); `pnpm eval-bids-q --baseline nope --candidate tree-bid-v4` (prints `eval-bids-q: unknown strategy nope`, exit 1); `pnpm generate-data run --run-id q4-doccheck --players 3 --games 4 --shard-size 4 --record bids --strategies <3 x tree-bid-v3-explore+plan-play-v1> --out <scratch>` then `pnpm generate-data validate --run-id q4-doccheck --out <scratch>` (ran, 4 games, 4.1 s; scratch outside repo). Cited from evidence, not rerun: the real 4-run generation (`evaluation/data-round-4.md`), `q4-extract`/`q4-train`/`q4-export` with `OMP_NUM_THREADS=1` (`evaluation/training-cost.md`, `offline-report.txt`), the 2,000-game gate (`evaluation/eval-bids-q-gate.txt`). Note `pnpm generate-data run --help` is NOT supported (unknown option); docs do not claim it.
- PASS `pnpm lint` (eslint + prettier check) and `pnpm typecheck`.
- PASS artifacts: CONTEXT.md rewritten (about 67 lines), DECISIONS.md D-008, this record.

## Files
Changed: docs/architecture.md, docs/bid-model.md, docs/card-play-model.md, docs/design.md, docs/development.md, src/players/README.md, CONTEXT.md, DECISIONS.md. Added: this record. No src, test or package.json change.

## Deviations
- Negative-result adaptation (operator instruction): no seated-string change; registered names added to lists instead.
- docs/card-play-model.md was edited (not named in the plan) because it lists registered strategy names in two places.
- Name lists also gained `tree-bid-v3-explore`, which the old lists lacked.
- README.md not changed: its only strategy mention is a prose overview ("random, the heuristics, tree-bid-v1, tree-bid-v2"), not a registry list.
- The bench in section 9.6 was a throwaway script (not in the repo); the docs say so.

## Gotchas
- BSD sed needs `-i ''`; prettier reflowed the README table when rows were added (ran `prettier --write` on touched docs).
- The old docs already omit `tree-bid-v3-explore`; lists now agree with `STRATEGY_NAMES`.

## For the next iteration
None (final). To seat v4 later: new evidence of a met paired gate, then change `GameService.createGame`, `seat-strategy.test.ts` and the docs' seated string.
