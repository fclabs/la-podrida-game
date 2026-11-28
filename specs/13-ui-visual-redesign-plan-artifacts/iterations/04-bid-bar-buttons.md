# Iteration 4: Bid bar and button hierarchy

Commit: message `Phase 13: all-numbers bid bar with forbidden hint and button hierarchy`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1316: `pnpm vitest run --project ui tests/ui/bid-options.test.ts` -> legal 0,1,3 with hand 3 gives 0..3, null only for 2. PASS.
- VC-1317: same file -> hand 0 with legal 0,1 gives only those two. PASS.
- VC-1318: `pnpm vitest run --project ui tests/ui/bid-bar.test.tsx` -> dealer: disabled struck `2` named `2, prohibido` + dealer note; two missing -> `Prohibido pedir 1, 2: ...`; none missing -> no note; non-dealer -> `No disponible: 2.`. PASS.
- VC-1319: same file -> `legalMoves` empty or plays only, hand of 3: bar renders nothing. PASS.
- VC-1320: same file -> bid buttons `btn-primary`, `Planilla` `btn-secondary`, `Saltar` and score-sheet `Cerrar` `btn-tertiary`. PASS.
- VC-1321: same file -> after a hanging POST every `.btn-primary` is disabled and has `btn-disabled`. PASS.
- VC-1322 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137` + headless Chrome over CDP, `aiCount: 3` game (13-card hand). To get forbidden numbers while the human is not the dealer, a page script rewrote the GET response (removed `bid:2`, `bid:5`, set `dealer` 0): display only. Viewports 1280x800 and 375x667, light and dark. Screenshots inspected (1280 light, 1280 dark, 375 dark, Saltar dark). Seen: filled green bid buttons, outlined `Planilla`, underlined text `Saltar`, clearly different; forbidden 2 and 5 grey, struck through, with the note `Prohibido pedir 2, 5: ...`. Computed: bid fill rgb(31,111,74) / dark rgb(95,192,140); forbidden bg #dedad0 / dark #2a312c, `line-through`, `not-allowed`, no shadow; all controls 44px tall. Tab focus: every control (toggle, Planilla, bids, Saltar) shows a 3px solid outline with 2px offset (`--text` on buttons, accent on theme toggle options); ring visible in the dark screenshot. `scrollWidth` = `innerWidth` at both sizes. Not checked: Firefox/Safari; keyboard focus on `Reintentar`.
- `pnpm typecheck` exit 0; `pnpm lint` exit 0 (zero warnings); `pnpm vitest run --project ui` -> 29 files, 370 passed. PASS.
- `git diff --name-only 73397be -- src app/api` -> empty. PASS.

## Files
Added: `app/_client/bid-options.ts`, `tests/ui/bid-options.test.ts`, `tests/ui/bid-bar.test.tsx`, `iterations/04-bid-bar-buttons.md`.
Changed: `app/_client/bid-bar.tsx`, `bid-bar.module.css`, `copy.ts`, `game-page.tsx`, `game-page.module.css` (`.button` removed), `score-sheet.tsx`, `score-sheet.module.css` (`.close` removed), `app/globals.css`, `tests/ui/tap-targets.test.ts`, `static-rules.test.ts`, `moves.test.tsx`, `animation.test.tsx`, `CONTEXT.md`.
Deleted: none.

## Deviations
- Forbidden numbers are disabled `<button>` elements (not spans) so they are really disabled; the `controls()` helper in `moves` and `animation` tests ignores `, prohibido` buttons so legal-control counts stay as in spec 09. Behavior assertions unchanged.
- `bidOptions` also keeps a legal bid above `handSize` (never hides a legal move).
- Added copy `bidPrompt` (`Tu pedido`), labelling the group, as the plan allowed.
- Theme toggle options not moved to `.btn-tertiary` (optional in the carry-over).
- No new decision (DECISIONS.md unchanged).

## Gotchas
- `block()` in `tap-targets.test.ts` fails on a rule preceded by a comment: the globals button comment sits inside the base rule.
- A 200 move response queues events (Saltar shows); a 409 jumps (no Saltar).
- Forbidden demo needs the human as dealer, which a fresh game never has at hand 1; the manual check rewrote the GET.

## For the next iteration
- Bid bar still renders after the hand/table in `game-page.tsx`; iteration 6 must place it in the hand region (outside the felt).
- Give `Nueva partida` (both `.link`s), `Última baza`, `Continuar partida`, `Empezar partida`, `Cómo se juega` and its `Cerrar` their level classes when touched; update `tap-targets.test.ts` selectors if their module classes go.
- New component files go in `LITERAL_TEXT_FILES`.
