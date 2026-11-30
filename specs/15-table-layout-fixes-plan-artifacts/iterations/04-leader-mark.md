# Iteration 4: UI leader mark

Commit: see `git log` (message `Spec 15: mark the card leading the current trick (ring, Va ganando tag, dimmed others)`).

## Criteria (all PASS; `pnpm exec vitest run tests/ui`, file `tests/ui/leader-mark.test.tsx`)
- VC-1508, VC-1509, VC-1512 (TrickPile tests), VC-1510, VC-1511 (display tests), VC-1513 and VC-1529 (GamePage tests: load with/without `currentTrickLeader`; 200 without `leader` shows no mark during the animation, mark on the view's seat when the queue empties and after `Saltar`): PASS.
- VC-1522 [unit]: PASS. Ratios measured: light leader/felt 3.28, leader-edge/card-face 9.73, tag text (`--card-black`)/`--leader` 11.07; dark leader/felt 5.61, leader-edge/card-face 9.73, tag 9.37.
- VC-1523 PASS (source scan + event leader on a non-highest card), VC-1525 PASS, VC-1526 PASS.
- VC-1521 [manual]: no animation was added to ring or tag (verify stage).
- `pnpm typecheck`, `pnpm lint`, `pnpm test`: PASS (2425 passed, 30 skipped). `tests/ui/display.test.ts` "every move response of real games" got a 30 s timeout: it takes ~3 s alone and exceeded the default 5 s under the full parallel run (twice).

## Names
- Data attributes `data-leader="true"`, `data-dimmed="true"`, tag `data-part="leader-tag"`; copy keys `leaderTag`, `leaderAriaSuffix`; tokens `--leader`, `--leader-edge`; `DisplayModel.leader`; prop `TrickPile.leader`.
- Opacity used: 0.7 (D-009: 0.6 left spanish bastos at 2.87:1 on the light felt).
- `shape.ts` and `api-types.ts`: not widened; they only check top-level shape.

## Files
Changed: `app/_client/display.ts`, `table.tsx`, `trick-pile.tsx`, `trick-pile.module.css`, `copy.ts`, `app/globals.css`, `tests/ui/design-tokens.test.ts`, `display.test.ts` (timeout only); specs (orchestrator amendments) `15-table-layout-fixes.md`, `.review.md`, `-plan.md`; artifacts. Added: `tests/ui/leader-mark.test.tsx`. Deleted: none. `game-page.tsx` unchanged.

## Deviations
- Two-tone ring and extra token `--leader-edge` per the amended spec. Opacity 0.7 not 0.6 (A-3).

## For the next iteration
- Manual checks still open: VC-1504, VC-1506, VC-1521, VC-1522 (dimmed marks >= 3:1, both themes, both decks), VC-1527.
- The tag straddles the card bottom (`bottom: -9px`); check it against neighbours at 6 seats and 375 px.
- Docs: `docs/development.md` §17 needs the leader mark, `DisplayModel.leader`, copy and tokens.
