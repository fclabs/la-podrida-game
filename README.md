# La Podrida

La Podrida is a trick-taking card game, the Hispanic version of _Oh Hell!_, in which each player must predict exactly how many tricks they will take. This project lets you play it in the browser: one human against 2–5 AI players. The backend is authoritative: it holds the game state, computes each player's legal moves and accepts the player's choice, while the browser only renders the view it gets and sends back the chosen move. Every state change is persisted, so a game can be resumed, audited and replayed.

The repository currently holds the project foundation (Next.js app, test runner, lint-enforced architecture rules, validated configuration and CI), the game core (rules engine, scoring, AI players and simulator; in the default `argentina-fidepo` preset the AI bids with a model trained offline and plays its cards by simulation, see the [AI players overview](src/players/README.md), the [bid model](docs/bid-model.md) and [card-play model](docs/card-play-model.md) guides), persistence, the game service that ties them together, and the HTTP API in front of it. A full game can already be played over HTTP with `curl` against `pnpm dev` (see [HTTP API](docs/development.md#16-http-api) in the development guide). The browser UI is built on top of it: a green felt table with the players seated around it, a central trick pile, redrawn cards, a hint of the forbidden bid, a branded new-game page with a short rules dialog, and light and dark themes (system default, with a manual toggle). See [UI](docs/development.md#17-ui).

## Prerequisites

- **Node.js 24** (the version is in `.nvmrc`; `nvm use` picks it up).
- **pnpm 10** (the exact version is pinned in `package.json` `packageManager`; with Corepack enabled, `corepack enable` installs it).
- Optional: **[uv](https://docs.astral.sh/uv/)**, only to retrain the AI's bid model (`ml/bid-model`, Python 3.14); the app never needs it.

## Getting started

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Then open <http://localhost:3000/>. You should see the **La Podrida** new-game page; enter a name and press `Empezar partida` to play.

No environment variables are needed for local development; every setting has a default (see [Configuration](docs/development.md#5-configuration)).

## Commands

| Command               | What it does                                                                                                                                                           |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`            | Start the Next.js development server on <http://localhost:3000/>.                                                                                                      |
| `pnpm build`          | Production build (`next build`).                                                                                                                                       |
| `pnpm typecheck`      | Type-check the whole project (`app/`, `src/`, `tests/`, `scripts/`) with TypeScript `strict`.                                                                          |
| `pnpm lint`           | Run ESLint (zero warnings allowed) and check formatting with Prettier. Also enforces the layer rules.                                                                  |
| `pnpm format`         | Rewrite files to the project format with Prettier.                                                                                                                     |
| `pnpm test`           | Run the tests in `tests/unit`, `tests/contract` and `tests/api` with Vitest.                                                                                           |
| `pnpm test:sim`       | Run the long-running simulation tests in `tests/sim` (not part of `pnpm test`).                                                                                        |
| `pnpm simulate`       | Play batches of all-AI games and print average scores and the made-bid rate; `--strategy <name>` picks the AI (see the development guide).                             |
| `pnpm blob-checks`    | Check a real Vercel Blob store: exclusive create-only writes, consistent reads, ascending listing, delete (needs `BLOB_READ_WRITE_TOKEN`; see the deployment runbook). |
| `pnpm bench-moves`    | Measure move latency (p95) over HTTP on a deployed URL: `--base-url`, `--scenario warm\|stale\|cold`.                                                                  |
| `pnpm smoke`          | Play a whole game over HTTP on a deployed URL and call the cron route (`--base-url`, needs `CRON_SECRET`).                                                             |
| `pnpm measure:bundle` | After `pnpm build`, print the gzip size of the JavaScript chunks and the total size of the `woff2` fonts (budgets in the development guide, UI chapter).               |
| `pnpm generate-data`  | Play seeded all-AI games and record every decision to gzip JSONL shards; `run` and `validate` (see the development guide).                                             |
| `pnpm eval-bids`      | Compare the bid strategies `random`, `baseline-v1-tobid` and `tree-bid-v1` on the same seeded games and print made-bid rates (see the bid model guide).                |
| `pnpm eval-plays`     | Compare the card-play policies `to-bid-v1` and `plan-play-v1` on the same seeded games, with paired intervals and a gate (see the card-play model guide).              |

Before pushing, run the same checks CI runs:

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm test:sim && pnpm build
```

## Documentation

- [Development guide](docs/development.md): project layout, architecture import rules, tests, configuration, CI, conventions, and the HTTP API with a worked `curl` session.
- [AI players](src/players/README.md): overview of the AI strategies (`random`, the heuristics, `tree-bid-v1`, `tree-bid-v2`) and how each one bids and plays.
- [Bid model](docs/bid-model.md): how the AI bids, and how its decision tree is generated, trained, evaluated and replaced.
- [Card-play model](docs/card-play-model.md): how the AI plays its cards (hand history, card tracking, Monte-Carlo rollouts), how to evaluate it, and its limits.
- [Game rules](docs/game_rules.md): how La Podrida is played and its regional variants.
- [System design](docs/design.md): what the system does: components, domain model and game logic.
- [Architecture](docs/architecture.md): how it is built and run: stack, module boundaries, storage, API, security.
- [Deployment runbook](docs/deployment.md): launching on Vercel, the preview checks, the manual checklist, rollback and the launch record.
- [Implementation phases](docs/implementation.md): the order the MVP is built in, phase by phase.

## License

See [LICENSE](LICENSE).
