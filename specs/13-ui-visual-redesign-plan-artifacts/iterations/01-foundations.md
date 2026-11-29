# Iteration 1: Foundations - tokens, fonts, shell, baseline

Commit: see `git log` (message `Phase 13: design tokens, fonts, page container and bundle baseline`); the SHA is reported by the implementer, not stored here (a commit cannot contain its own hash).

## Criteria
- Baseline (`rm -rf .next` not needed on first build; `pnpm build` on clean tree at 73397be, then `node scripts/measure-bundle.mjs`): JS gzip 193381 bytes (188.85 KB) over 8 files; woff2 0. PASS (recorded).
- VC-1349: `pnpm vitest run --project ui tests/ui/design-tokens.test.ts` -> 67 passed. PASS.
- VC-1350: same file, contrast tests, light, dark (forced) and dark (system) -> PASS.
- VC-1343: `pnpm vitest run --project ui tests/ui/static-rules.test.ts` -> 4 passed. PASS.
- VC-1348 (first half): same file, matchMedia/innerWidth/resize test -> PASS.
- FR-1351 / NFR-1304 first reading: `rm -rf .next && pnpm build && pnpm measure:bundle` -> build OK; `woff2 total: 71748 bytes (70.07 KB) over 2 files` (>0, <=200). PASS. JS gzip 193381 bytes (delta 0).
- VC-1342 partial: `pnpm typecheck` exit 0; `pnpm lint` exit 0 (zero warnings); `pnpm vitest run --project ui` -> 23 files, 310 passed; `git diff --name-only 73397be -- src app/api` -> empty. PASS.
- Artifacts: CONTEXT.md, DECISIONS.md, this file exist. PASS.
- Not run: any manual rendering check (none required in this iteration; fonts and themes are not visually verified yet).

## Files
Added: `app/fonts/playfair-display-700-latin.woff2`, `app/fonts/inter-variable-latin.woff2`, `scripts/measure-bundle.mjs`, `tests/ui/design-tokens.test.ts`, `tests/ui/static-rules.test.ts`, artifacts, `specs/13-*` (spec, plan, review; previously untracked).
Changed: `app/globals.css`, `app/layout.tsx`, `package.json` (script `measure:bundle` only).
Deleted: none.

## Deviations
- D-001: next/font/local instead of next/font/google (user decision, NFR-1304 failed with google at 266.92 KB).
- D-002: font variables not redeclared in `:root`.
- Contrast: `--text` on `--card-face` is not tested (invalid in dark by design); card marks are tested against the face instead. Light `--muted`, `--border` and `--card-oros` values were adjusted from spec 09 to meet NFR-1302.

## Gotchas
- next/font/google `subsets` only controls preload; all unicode-range files are emitted.
- `.mjs` scripts need `import process from 'node:process'` (eslint `no-undef`); no `console`.
- Measure after `rm -rf .next` to avoid stale media files.
- Dark palette is written twice (media query and `[data-theme='dark']`); tests assert equality.

## For the next iteration
- Iteration 2 sets `document.documentElement.dataset.theme` (`light`/`dark`/`system`); tokens already react. `<html>` already has `suppressHydrationWarning` and the font variable classes; add the inline script in `app/layout.tsx` inside `<head>` or `<body>` without removing them.
- Add `tests/ui/static-rules.test.ts` literal-text section (needs a file list) starting with iteration 2.
- Use `.container` / `.container-narrow` when pages adopt them (iterations 5, 7, 8).
