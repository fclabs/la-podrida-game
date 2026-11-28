# Iteration 2: Theme toggle

Commit: message `Phase 13: theme toggle with stored choice applied before first paint`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1331: `pnpm vitest run --project ui tests/ui/theme-toggle.test.tsx` -> Claro/Oscuro/Sistema set `data-theme`, store the value, mark `aria-pressed`. PASS.
- VC-1332: `pnpm vitest run --project ui tests/ui/theme.test.ts` -> `system` for missing, `blue`, `""`, throwing `getItem`; failing `setItem` keeps the attribute (toggle test) with no alert. PASS.
- VC-1333: same file, independence of theme and slot keys, both directions. PASS.
- VC-1351: `pnpm vitest run --project ui tests/ui/layout-theme-script.test.tsx` -> `<html suppressHydrationWarning>`, script in try/catch, stored dark/light sets the attribute, throwing localStorage/getItem and system/invalid leave it unset. PASS.
- VC-1352: toggle test file -> present on `/` and `/game/[id]`; `renderToString` first render has `Sistema` pressed with `dark` stored; after mount the stored choice is pressed. PASS.
- VC-1348 second half (new literal-text test for `theme.ts`, `theme-toggle.tsx`): `pnpm vitest run --project ui tests/ui/static-rules.test.ts` PASS.
- VC-1334 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137` + headless Chrome 158 over CDP (`Emulation.setEmulatedMedia prefers-color-scheme: dark`, script in the scratchpad). Observed on `/`: dark OS + no stored value -> `data-theme` unset, body bg rgb(18,22,19), `Sistema` pressed; click `Claro` -> `data-theme=light`, bg rgb(244,241,234), stored `light`, at once; reload -> `data-theme` was already `light` when `<body>` first appeared (MutationObserver injected with `Page.addScriptToEvaluateOnNewDocument`), so no flash; same for stored `dark` after clicking `Oscuro`; `Sistema` with dark OS dark, switching OS emulation to light turns it light. Screenshot of dark `/` inspected (toggle top right, pressed option bold with accent underline). Not checked: the toggle on the game page in a real browser (jsdom only).
- `pnpm typecheck` exit 0; `pnpm lint` exit 0 (zero warnings); `pnpm vitest run --project ui` -> 26 files, 334 passed. PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `app/_client/theme.ts`, `theme-toggle.tsx`, `theme-toggle.module.css`, `tests/ui/theme.test.ts`, `theme-toggle.test.tsx`, `layout-theme-script.test.tsx`, `iterations/02-theme.md`.
Changed: `app/layout.tsx`, `app/_client/copy.ts`, `new-game-page.tsx` + `.module.css` (`.header`), `game-page.tsx`, `tests/ui/static-rules.test.ts`, `animation.test.tsx`, `full-game.test.tsx`, `game-over.test.tsx`, `moves.test.tsx` (button selectors exclude the toggle group only), `CONTEXT.md`.
Deleted: none.

## Deviations
- The plan lists `tests/ui/static-rules.test.ts` as an extension; done. Four spec 09 tests were touched (not in the plan's Touches) solely because they count all page buttons and the toggle adds three; assertions unchanged.
- The `<script>` is in `<head>` (React renders it as a normal element; hydration is covered by `suppressHydrationWarning` on `<html>`).
- No new decision (DECISIONS.md unchanged).

## Gotchas
- Layout test needs `vi.mock('next/font/local')` and a css mock; it calls `RootLayout()` directly and walks the element tree.
- Added 3 toggle buttons shift any `getAllByRole('button')` count; exclude `[aria-label="Tema"]`.

## For the next iteration
- Iteration 3+ append new component files to `LITERAL_TEXT_FILES` in `static-rules.test.ts`.
- Button-count tests exclude the toggle via `aria-label` = `COPY.themeLabel`; keep using it.
- Iteration 4 may give toggle options `.btn-tertiary`; `theme-toggle.module.css` currently carries its own 44 px rule (tested in `theme-toggle.test.tsx`).
