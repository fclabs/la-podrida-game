# CONTEXT (after Iteration 2)

## Current state
- Branch `phase-13-ui-redesign`, BASE = `73397be` (verified with `git log`). Iteration 1: tokens, fonts, containers, bundle script, two static tests. Iteration 2: theme toggle (`theme.ts`, `ThemeToggle`, layout inline script).
- Markup changed only by the toggle: `/` has a `<header>` with `ThemeToggle`; the game ready view's `.bar` starts with `ThemeToggle`. `src/**` and `app/api/**` untouched.
- **Baseline (BASE, clean tree, `pnpm build` then `pnpm measure:bundle`)**: JS gzip total of `.next/static/chunks/**/*.js` = **193381 bytes (188.85 KB), 8 files**; woff2 total = **0 bytes**.
- After iteration 1: JS gzip 193381 bytes (unchanged); woff2 **71748 bytes (70.07 KB), 2 files** (limit 200 KB, NFR-1304). NFR-1305 allows JS gzip <= 193381 + 20 KB (20480) = 213861 bytes.
- Fonts are self-hosted via `next/font/local` (D-001), not next/font/google.

## File map
- `app/globals.css` - tokens (light `:root`, dark via `@media (prefers-color-scheme: dark) { :root:not([data-theme='light']) }` and `:root[data-theme='dark']`), box-sizing, base font, `.container`, `.container-narrow`.
- `app/layout.tsx` - `localFont` x2, variable classes on `<html lang="es">`, `suppressHydrationWarning`, `<head>` with an inline `<script>` (`THEME_SCRIPT`) that sets `data-theme` from `la-podrida:theme` when `light`/`dark`, inside try/catch.
- `app/_client/theme.ts` (pure), `theme-toggle.tsx` + `theme-toggle.module.css` (`.group`, `.option`, 44 px min size). `copy.ts` gained `themeLabel/themeLight/themeDark/themeSystem`.
- `app/fonts/playfair-display-700-latin.woff2` (23316 B), `app/fonts/inter-variable-latin.woff2` (48432 B).
- `scripts/measure-bundle.mjs` - run via `pnpm measure:bundle` after `pnpm build`.
- `tests/ui/design-tokens.test.ts` (VC-1349, VC-1350), `tests/ui/static-rules.test.ts` (VC-1343, VC-1348 both halves; `LITERAL_TEXT_FILES` list at the bottom).
- `tests/ui/theme.test.ts` (VC-1332, VC-1333), `theme-toggle.test.tsx` (VC-1331, VC-1352), `layout-theme-script.test.tsx` (VC-1351; mocks `next/font/local` and the css import, reads the script from the layout element tree and runs it with `new Function`).

## Public interfaces
- Tokens (all defined in light and dark unless noted): `--bg --surface --text --muted --border --accent --accent-text --danger --highlight --felt --felt-edge --card-face --card-back --shadow --disabled-bg --disabled-text`. Suit tokens `--card-red --card-black --card-oros --card-copas --card-espadas --card-bastos` are defined once in `:root` (card face is light in both themes) and inherited by dark.
- Dark `--felt-edge` is a light green rim (#4f9a74) so the felt edge keeps 3:1 against the dark page; light `--felt-edge` is dark green.
- Dark palette duplicated in the media block and `[data-theme='dark']`; the test asserts they are equal. Keep them in sync.
- `data-theme` values: `light`, `dark`, `system` (absent = system). The toggle writes all three on click; the layout script sets only `light`/`dark`.
- `theme.ts`: `ThemeChoice`, `THEME_KEY = 'la-podrida:theme'`, `THEME_CHOICES`, `readTheme(storage|null): ThemeChoice` (`system` on any failure), `writeTheme(storage|null, choice): boolean`.
- `ThemeToggle` (no props): `role=group` named `Tema`, three buttons `Claro/Oscuro/Sistema` with `aria-pressed`; uses `useClientDeps().storage()`, so it must sit under `WithClientDeps` (both pages do). First render is `Sistema`; stored choice read in an effect.
- Rendered on `/` (header, top right) and the game ready view (first item of `.bar`). Not on loading/error/no-access states.
- Fonts: `--font-display` (Playfair Display 700), `--font-body` (Inter variable); set on `<html>` by next/font. The `html` rule is `font-family: var(--font-body), Inter, system-ui, ...`. Headings later use `font-family: var(--font-display), 'Playfair Display', Georgia, serif`. `--font-display`/`--font-body` are NOT declared in `:root` (D-002).
- Containers (global classes): `.container` (full width, 16 px side padding; at min-width 1024px max-width 1120px and 24 px padding, centered), `.container-narrow` (max-width 480px, centered).
- `pnpm measure:bundle`: prints `js gzip total: N bytes (K KB) over F files` and `woff2 total: ...`.

## Conventions & invariants (ground rules)
- Nothing under `src/**` or `app/api/**` changes; never edit `*-frozen.md`. `git diff --name-only 73397be..HEAD -- src app/api` must print nothing.
- `app/**` (not api) must not import `app/api/**` or values from `src/**` (`tests/ui/boundaries.test.ts`).
- All Spanish user text in `app/_client/copy.ts` (BR-1306); no `<img>`, no image files, no `url()` to images; no new `dependencies`/`devDependencies` (static-rules test pins the dependency list).
- No `matchMedia`/`innerWidth`/`resize` in `app/_client`; responsiveness is CSS media queries only: `@media (min-width: 768px)` and `@media (min-width: 1024px)` for the container.
- Never weaken behavior assertions in spec 09 tests; update selectors only where markup moves. Use `COPY` for texts.
- Manual checks: look at the real rendering (`FILE_STORE_DIR=/tmp/podrida pnpm dev`); record NOT RUN if unable, never PASS.
- Gate per iteration: criteria + `pnpm typecheck` + `pnpm lint` (zero warnings; `pnpm format` fixes) + `pnpm vitest run --project ui`. Full `pnpm test` in iteration 10.
- Button level classes belong to iteration 4; nothing here defines them.
- Rebuild from clean (`rm -rf .next`) before measuring.

## Commands
`pnpm install --frozen-lockfile`; `pnpm dev`; `pnpm typecheck`; `pnpm lint`; `pnpm format`; `pnpm test`; `pnpm vitest run --project ui [file]`; `pnpm build`; `pnpm measure:bundle`. Node v26 vs engine 24 warning is harmless.

## Known gaps
- No page adopts `.container`/`.container-narrow` yet.
- Page headings do not use `--font-display` yet.
- Literal-text test covers `theme.ts` and `theme-toggle.tsx`; later iterations append their new/rewritten files to `LITERAL_TEXT_FILES`. `app/layout.tsx` is not listed (its pre-existing `metadata.title` equals `COPY.title`).
- Spec 09 tests that count page buttons (`moves`, `animation`, `full-game`, `game-over`) now exclude buttons inside `[aria-label="Tema"]`.
- Toggle markup is minimal (iteration 7/8 restyle headers); toggle options use local CSS, not `.btn-tertiary` (iteration 4 owns button levels; adopt it then).
- Contrast tested on hex tokens only; `--shadow` is not a colour pair. Highlight is tested for `--text` on it.
