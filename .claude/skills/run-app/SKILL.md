---
name: run-app
description: Launch the La Podrida Next.js app locally and drive it in a headless browser to see a change working — including the /stats page, which needs seeded data. Use when asked to run the app, check a page in the browser, or take a screenshot.
---

# Run La Podrida and look at it in a browser

The app is a Next.js dev server (`pnpm dev`). The default driver is `file`, writing to `.data/`;
the `memory` driver loses everything when the server stops and a separate script cannot see it. Always use a **scratch** file store, never `.data/`.

## 1. Start the server on a scratch store

```bash
S=$(mktemp -d)                          # scratch store; delete it when done
export STORAGE_DRIVER=file FILE_STORE_DIR=$S
pnpm seed-stats 40                      # optional: fake finished games so /stats has data
(pnpm dev -p 3111 > $S/dev.log 2>&1 &)
timeout 90 bash -c 'until curl -sf http://localhost:3111/api/stats >/dev/null; do sleep 2; done'
curl -s http://localhost:3111/api/stats | head -c 400    # {"totals":{"games":40,...},"human":...}
```

`pnpm seed-stats [games]` refuses to run unless `FILE_STORE_DIR` is set explicitly (the default `.data/` may hold real games). The synthetic humans score
lower than the AIs on purpose, so the two groups land apart on the curve. Skip the seed to see the empty
state ("Todavía no hay partidas terminadas.").

To get real data instead, play a game in the browser; `/stats` is linked from the game-over screen.

Stop it with `lsof -ti:3111 -sTCP:LISTEN | xargs -r kill` (not `pkill -f`).

## 2. Drive it with Playwright

There is no `chromium-cli` and the repo does not depend on Playwright. Install the library into a
throwaway directory (not the repo) and reuse a Chromium already in the Playwright cache, so nothing
has to be downloaded:

```bash
P=$(mktemp -d) && (cd $P && npm init -y >/dev/null && npm i playwright-core 2>&1 | tail -1)
CHROME=$(find ~/Library/Caches/ms-playwright -path '*chromium_headless_shell*' -name chrome-headless-shell -type f | head -1)
cat > $P/shot.mjs <<JS
import { chromium } from '$P/node_modules/playwright-core/index.mjs';
const b = await chromium.launch({ executablePath: '$CHROME' });
const p = await b.newPage({ viewport: { width: 420, height: 1100 } }); // phone width
const errs = [];
p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
p.on('pageerror', (e) => errs.push(String(e)));
await p.goto('http://localhost:3111/stats');
await p.waitForSelector('[data-part="human-stats"]');
await p.screenshot({ path: '$P/stats.png', fullPage: true });
console.log('console errors:', JSON.stringify(errs));
await b.close();
JS
node $P/shot.mjs
```

Then **look at** `$P/stats.png` (Read it). Expect: a totals card, then "Jugadores" and "Máquina" cards,
each with five numbers, and between them one card with a single bell curve (dots for the latest
game's scores and the AI average) and a table of the AI models. `console errors` must be
`[]`. If `$CHROME` is empty, run `npx playwright install chromium` once.

Selectors worth knowing: `[data-part="human-stats"]`, `[data-part="ai-stats"]`,
`[data-part="curve-mark"]`, `[data-part="stats-totals"]`. The small round "N" at the bottom-left is
the Next.js dev badge, not part of the page.

## Gotchas

- Run `pnpm` scripts from the repo root; they resolve `@/` imports through `tsx`. A script placed
  outside the repo fails with `ERR_REQUIRE_ASYNC_MODULE`.
- Game ids are 26 characters of `a-z2-7` (no `0`, `1`, `8`, `9`); hand-made ids with other digits
  are rejected.
- `/api/stats` is `force-dynamic`: re-seeding is visible on the next request, no restart needed.
