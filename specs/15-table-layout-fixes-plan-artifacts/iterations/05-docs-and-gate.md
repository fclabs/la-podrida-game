# Iteration 5: Documentation and regression gate

Commit: see `git log` (message `Spec 15: document table layout, leader contract and manual checks`). BR-1504 base: 5269eeacfdaabc8267438c7fd4aa5151d24f021d.

## Criteria
- Docs free of references: `grep -rn "15-table-layout" docs` finds nothing. PASS.
- No stale statement: `grep -rn -iE "pile-empty|dashed placeholder|trump card beside the pile" docs --include='*.md'` finds nothing (also no "trick pile" / "central pile" left). PASS.
- VC-1524 PASS: `git diff --name-only 5269eea..HEAD -- src app/api` lists `app/api/_lib/schemas.ts`, `src/domain/{schemas,types}.ts`, `src/engine/{engine,view}.ts`, `src/state/game-state-manager.ts` (all in spec section 7); no `package.json`, `pnpm-lock.yaml` or image file changed. `scripts/smoke.ts` is outside the check (D-004). No `matchMedia`/`innerWidth`/`resize` use or `trickWinner` import under `app/_client` (BR-1507).
- VC-1528 PASS: `pnpm typecheck`, `pnpm lint` (includes prettier on docs), `pnpm test` (149 files passed, 1 skipped; 2425 tests passed, 30 skipped), `pnpm test:sim` (5 files, 3605 tests), `pnpm build` all exit 0. Spec 13 accessible names unchanged except the placeholder `img` removed and `, va ganando` added.
- Getting-started commands cited: `pnpm dev` with `FILE_STORE_DIR` started and `GET /api/presets` answered 200. `pnpm smoke` was not run (needs a deployment).
- Artifacts: `CONTEXT.md` rewritten (shipped system, no placeholders); no new decisions; records 01-05 present.

## Docs changed
`docs/development.md` sections 10.2 (leader paragraph), 14.7, 14.12, 15.6, 15.11, 16.1, 16.7, 17.1, 17.5, 17.6, 17.7, 17.8, 17.9 (steps 6 and 14 reworded, new steps 15-19), 17.10, 20; `docs/design.md` (event and view type sketches); `docs/deployment.md` 2.6 (retry step ignores `leader`).

## DECISIONS.md judgement
- D-001 (no helper), D-002 (property test seat handling), D-005 (test helpers), D-010 (data attributes): internal; not documented.
- D-003 (strip in `serializeCommit`): reflected in 14.7 and 14.12. D-004 (smoke retry): reflected in 15.11, 20 and deployment 2.6.
- D-006 (band, absolute trump, one breakpoint, clamp): reflected in 17.6 and 17.7. D-007 (`Sin triunfo` kept): reflected in 17.6.
- D-008 (two-tone ring) and D-009 (opacity 0.7): reflected in 17.6, 17.7 and 17.10.

## Deviations / deferred
- The 6-seat 375 x 667 page height was NOT re-measured (no browser driver available in this iteration). 17.10 says the old 826 px figure no longer applies and the new one is to be measured via 17.9 step 19; no number was invented. Deferred to verify.
- Not confirmed in a browser: 375 x 667 six-seat layout, viewports under about 360 px (documented in 17.10).
- No code changed.

## For verify (hands off)
- Manual VCs: VC-1504, VC-1506, VC-1521, VC-1522 (dimmed marks >= 3:1, both themes), VC-1527. Procedure: `docs/development.md` section 17.9 steps 15-19 (and 14, 18). Also measure the page height (step 19) and the `Va ganando` tag against neighbours at 6 seats.
- Opacity note for FR-1506 / VC-1508: shipped dimming is 0.7, not the spec's 0.6 (spec A-3 allows raising it: 0.6 gives 2.87:1 for Spanish bastos on the light felt). Tests assert `data-dimmed`, not the number.
- Test counts: 2425 passed / 30 skipped (`pnpm test`); 3605 (`pnpm test:sim`).
