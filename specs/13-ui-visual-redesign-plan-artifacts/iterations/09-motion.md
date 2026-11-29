# Iteration 9: Motion

Commit: message `Phase 13: card entry and bid indicator motion`; SHA reported by the implementer (a commit cannot contain its own hash).

## Criteria
- VC-1338: `pnpm vitest run --project ui tests/ui/display.test.ts` unchanged and passing (part of the full ui run: 37 files, 430 passed). PASS.
- VC-1339: `tests/ui/motion.test.tsx` -> after `Saltar` no `[data-motion]`, no `entering`/`pop` class, adopted view shown (bid bar present, no Saltar); after `trick-won` the pile is empty (`pile-empty` placeholder) and no `[data-motion]`. Also: the entering card is only the newest play, from `bottom` then `left` slot; bid-made pops only seat 1's indicator; queue empty clears. PASS.
- NFR-1306 (static): `tests/ui/static-rules.test.ts` -> every `@keyframes` in `app/**/*.css` (2: `pileEnter`, `bidPop`) lists only `transform`/`opacity`; durations <= 400/300 ms; reduced-motion rule present. PASS.
- VC-1340 (manual) PASS. `FILE_STORE_DIR=/tmp/podrida pnpm dev -p 3137`; headless Chrome over CDP (script in the scratchpad, 1280x800); a recorder polled `document.getAnimations()` every 16 ms and logged name, target, `effect.getTiming().duration`, keyframes. Created a 4-seat game from `/`, let the opening events play, bid and played cards through the UI (no Saltar). Saw: `pileEnter` on pile cards, duration 350 ms, props `transform` and `opacity`, start `translate(0, -92.4px)` for `top`, `translate(75.4px)` for `right`, `translate(0, 92.4px)` for `bottom`, `translate(-75.4px)` for `left`, opacity 0 -> 1, events 600-650 ms apart; `bidPop` on `[data-part=indicator]` of seats 2, 3, 0, 1 (slots top, right, bottom, left), 280 ms, `scale(1)` -> `scale(1.15)`. The recording had no animation for trick-won (the pile cards just disappeared; 0 `[data-motion]` nodes at the end, 2 pile cards of the current trick). Not checked visually frame by frame; observation is by API, not screenshots.
- VC-1341 (manual) PASS (by API). Same script with `Emulation.setEmulatedMedia` `prefers-reduced-motion: reduce`: the full opening and several tricks/bids played (pile had cards) and the recorder logged zero animations. Not checked with a real OS setting.
- `pnpm typecheck` exit 0; `pnpm lint` clean (eslint zero warnings + prettier); `pnpm vitest run --project ui` -> 37 files, 430 passed. PASS.
- `git diff --name-only 73397be -- src app/api app/_client/display.ts` -> empty. PASS.

## Files
Added: `tests/ui/motion.test.tsx`, `iterations/09-motion.md`.
Changed: `app/_client/trick-pile.tsx` + `.module.css`, `seat.tsx` + `.module.css`, `table.tsx`, `app/globals.css` (reduced-motion rule only), `tests/ui/static-rules.test.ts`, `CONTEXT.md`, `DECISIONS.md`.
Deleted: none.

## Deviations
- `table.tsx` is not in Touches: it passes `enteringSeat` / `popping` to the pile and seats (derivation of `bidEventPlaying`).
- Keyframes are in the two CSS modules, not `globals.css` (`:global()` inside `animation` breaks Prettier); `globals.css` has only the reduced-motion rule.
- `animation.test.tsx` not touched (markup unchanged apart from added attributes).

## Gotchas
- The static keyframes test parses by brace depth; keep keyframes names without `:global`.
- `bid-made` is inferred (empty trick, no lastTrick, highlight set); see D-007.
- The animation is on `.face`, inside the rotated pile card, so the offset is in the card's rotated frame (at most 8 degrees, imperceptible).

## For the next iteration
- Iteration 10 (verification and docs): add the motion checks (VC-1340, VC-1341, observation via `getAnimations()` with CDP emulation of reduced motion) to the `docs/development.md` section 17 checklist; still owed from earlier iterations: VC-1301, VC-1327 on a real device, VC-1344 full 4-player game, VC-1345, bundle and font measurements after the last change.
- Motion hooks for tests/docs: `[data-motion=enter|pop]`.
