# Iteration 7: `validate` refuses generator-version-1 datasets

Commit: see `git log` (message "Phase 14: validate refuses datasets recorded by generator version 1").
Branch: `phase-14-default-ruleset-update`.

## Criteria results

- PASS VC-1474 and VC-1471: `pnpm vitest run --project node tests/unit/datagen` -> 13 files, 189 tests pass.
- PASS manual proof: `pnpm --silent generate-data run --run-id t --games 3 --shard-size 3 --workers 1 --out $OUT`
  (exit 0), manifest `generator_version` set to 1, then `pnpm --silent generate-data validate --run-id t --out $OUT`:
  exit 1, stdout empty, stderr one line:
  `generate-data: validate: check 1 (manifest): run "t" was recorded by generator_version 1, this code is 2; it cannot be validated`
- PASS `pnpm typecheck && pnpm lint && pnpm test` -> typecheck, lint pass; test 128 files pass, 1 skipped, 2152 tests pass.
- PASS artifacts: CONTEXT.md rewritten, DECISIONS.md notes "no new decisions", this record.

## Files changed

- `scripts/datagen/validate.ts`: refusal right after `readManifest`, imports `GENERATOR_VERSION`.
- `tests/unit/datagen/no-trump.test.ts`: VC-1471 test reworked (validates only current-generator datasets,
  with and without null trumps; the rewrite-to-look-old part is gone); new VC-1474 test (deletes a games shard
  to prove the refusal precedes file checks).
- `docs/development.md` 19.11: old datasets are refused with a clear line; not resumable, not migrated.
- Specs amended by the orchestrator (`14-default-ruleset-update{,.review,-plan}.md`) committed with this.
- Artifacts: `CONTEXT.md`, `DECISIONS.md`, this record.

## Deviations

- None. The manifest has no manifest-level hash, so nothing needed rewriting when editing the literal.

## Gotchas

- `ValidationError` prepends `validate: check N (name): `, so the line is not the bare wording of the plan.
- The VC-1472 resume test (different line, from `run`) is unchanged.

## For the next iteration

- None. The orchestrator re-runs `verify-spec` next.
