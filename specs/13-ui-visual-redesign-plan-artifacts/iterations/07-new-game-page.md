# Iteration 7: New-game page

Commit: message `Phase 13: branded new-game page with rules dialog`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1328: `pnpm vitest run --project ui tests/ui/rules-dialog.test.tsx` -> wordmark (h1 `La Podrida`), tagline, inline SVG, secondary `Cómo se juega`; no `<dialog>` before the click; click calls `showModal` on the one `<dialog>` holding the five `<p>` of spec 6.3 (first one checked verbatim); `Cerrar` calls `close`, the `close` event focuses `Cómo se juega` (also for an Escape-style event). PASS.
- VC-1329: same file -> empty / whitespace name: `Empezar partida` disabled and helper shown; typing enables and hides it; create in flight (`hang`): disabled, no helper. PASS.
- VC-1330: same file -> valid unfinished slot: `Continuar partida` link has `btn-secondary`, the only `.btn-primary` is `Empezar partida`; no slot: link absent. PASS.
- VC-1355 (complete): same file -> exactly one `<dialog>` on `/`, `[role="dialog"]` count 0, no `p dialog`; with `last-trick-dialog.test.tsx` (iteration 6) both dialogs are native and opened by `showModal`. Scope note: the score sheet still has an explicit `role="dialog"` (restyled in iteration 8), so the "no other role=dialog" assertion covers `/` and the last-trick/rules components only. PASS.
- VC-1348: `tests/ui/static-rules.test.ts` lists `logo.tsx`, `rules-dialog.tsx`, `new-game-page.tsx`. PASS.
- VC-1356 (manual, rules dialog) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3147`, headless Chrome over CDP, 1280x800. Opened by click: focus on `Cerrar` (in dialog), `:modal` true. `Tab` x4 and `Shift+Tab`: focus alternated between `Cerrar` and `BODY` (browser UI, a one-control modal), never a page control behind it. `Escape`: dialog removed, focus on `Cómo se juega`. Reopened and `Cerrar` clicked: dialog removed, focus on `Cómo se juega`. Not checked: Firefox/Safari, screen reader.
- VC-1327 (partial, manual) PASS. `/` at 375x667 (mobile emulation), 768x1024 and 1280x800, light and dark, screenshots looked at (home, with `Continuar partida`, rules dialog open): felt band with the mark, wordmark and tagline, white surface card (dark surface in dark), disabled start button clearly greyed with the helper line, `Cómo se juega` outlined secondary, dialog readable, theme toggle works. `scrollWidth` = `innerWidth` at all six combinations. Only `/` was reviewed (the plan's "partial").
- Found and fixed by the manual run: the dialog and the continue link were first inside `<p>`, which caused React hydration errors in the dev log (`<div>`/`<h2>` in `<p>`); now `div` wrappers, dev log shows no hydration message on a re-run, and a test asserts no `p dialog`.
- `pnpm typecheck` exit 0; `pnpm lint` (eslint zero warnings + prettier) clean; `pnpm vitest run --project ui` -> 34 files, 416 passed. PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `app/_client/logo.tsx`, `logo.module.css`, `rules-dialog.tsx`, `rules-dialog.module.css`, `tests/ui/rules-dialog.test.tsx`, `iterations/07-new-game-page.md`.
Changed: `app/_client/new-game-page.tsx`, `new-game-page.module.css`, `copy.ts` (new keys, old `rules`/`rulesSections` removed), `tests/ui/static-rules.test.ts`, `tests/ui/tap-targets.test.ts`, `CONTEXT.md`.
Deleted: `app/_client/rules-button.tsx`, `rules-button.module.css`.

## Deviations
- Spec 09's rules dialog (five headed sections, button `Reglas`) is replaced by the spec 13 text (button `Cómo se juega`, five paragraphs); no test used the old copy. `new-game.test.tsx` needed no change (the helper sits outside the name label, so the label query still works).
- `tap-targets.test.ts`: the `/` `.submit` entry was removed (the button's size now comes from the global `.btn-primary`, already tested); labels of the two global entries mention the new users.
- `new-game-page.tsx` added to `LITERAL_TEXT_FILES` (not only the new files).

## Gotchas
- `static-rules` literal scan also reads backticked text in comments: a comment containing copy text with accents fails it.
- `<dialog>` and block elements must not sit in a `<p>`; hydration error only shows in the dev server log / overlay, not in jsdom.
- Helper text inside the `<label>` would change the field's accessible name; keep it outside.

## For the next iteration
- Iteration 8: `Nueva partida` links (`game-page.module.css .link`, `game-over.module.css .link`) still need a level class; the score sheet has an explicit `role="dialog"`; banner/notice overlays; the score sheet needs a container.
- `Logo` uses fixed white text on `--felt`; computed by hand: 5.05:1 (light #2e7d4f) and 10.2:1 (dark #174a30), both >= 4.5, but not covered by the token test.
- Dev "N" badge/issue overlay appears in screenshots only in dev mode.
