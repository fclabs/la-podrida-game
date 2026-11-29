# CONTEXT: spec 15 bid model (rewritten each iteration)

## Current state

After Iteration 3 of 11. The heuristic strategies `baseline-v1` and `baseline-v1-tobid` exist and are registered next to `random`, and the generator (`pnpm generate-data`) has the `--record bids` mode, the `play_mode` column, the `record` manifest param and versions schema 2 / generator 3. The 29 TypeScript bid features and their parity fixture exist (Iteration 3). Nothing else of spec 15 exists yet (no Python project, no tree strategy, no `eval-bids`). `STRATEGY_NAMES` is `['random', 'baseline-v1', 'baseline-v1-tobid']`; `tree-bid-v1` is added only in Iteration 10. `game-service` still seats `random` everywhere.

Branch: `fedecasta-ai/ai-bid` (do not switch; never push).

## File map

| Path | Role |
|---|---|
| `src/players/strategies/baseline.ts` | `baseline-v1`, `baseline-v1-tobid`, `playMode`, `fnv1a32`, `winProbability`, `estimateTricks`, `BASELINE_V1`, `UnsupportedDeckError`, `chooseToBidPlay` |
| `src/players/registry.ts` | registers `random`, `baseline-v1`, `baseline-v1-tobid` |
| `tests/unit/players/baseline.test.ts` | VC-1500..1506, 1553, 1558 (baseline half), golden pins |
| `tests/unit/players/registry.test.ts` | `STRATEGY_NAMES` assertion updated |
| `scripts/datagen/args.ts` | `--record all\|bids` (`RunOptions.record`, error `--record must be all or bids`) |
| `scripts/datagen/constants.ts` | `SCHEMA_VERSION = 2`, `GENERATOR_VERSION = 3`, `RECORD_MODES`, `RecordMode`, `DEFAULT_RECORD` |
| `scripts/datagen/schema.ts` | `play_mode` in `PendingDecisionRowSchema`; new `BidDecisionRowSchema`; `ManifestParamsSchema.record` |
| `scripts/datagen/recorder.ts` | `createRecorder(state, record = 'all')`; sets `play_mode`; in `bids` keeps bid rows only, no `hidden_*` |
| `scripts/datagen/game.ts` | `playRecordedGame({record})`: check 3 counts bid moves in `bids`; `replayAgainst({record})` compares only bids |
| `scripts/datagen/labels.ts` | `buildTables({record})` skips the play-row count check in `bids` |
| `scripts/datagen/manifest.ts` | `staleVersionMessage(runDir, runId)`: FR-1514 line from the two version fields only (before the manifest is parsed) |
| `scripts/datagen/run.ts` | resume guard compares `record` (`has a different record`); stale-version refusal first |
| `scripts/datagen/validate.ts` | stale-version refusal; `BidDecisionRowSchema` and `n_players x n_hands` rows per game in `bids` |
| `scripts/datagen/report.ts` | `formatReport(runId, status, stats, record = 'all')` prints `record: <mode>` as line 2 |
| `tests/unit/datagen/record-bids.test.ts` | VC-1510..1516, FR-1515 (CLI-level) |
| `src/players/features/bid-features.ts` | `FEATURES_VERSION`, `FEATURE_NAMES`, `BidInput`, `bidFeatures` (spec §7.5) |
| `scripts/make-bid-fixtures.ts` | writes `tests/fixtures/bid-features.json` (10 games x 5 players `baseline-v1`, 200 rows by fixed stride) |
| `tests/fixtures/bid-features.json` | `{ features_version, feature_names, rows: [{ input: BidInput, features: number[29] }] }`; in `.prettierignore` |
| `tests/unit/players/bid-features.test.ts` | VC-1533 TS half: fixture, coverage, hand-computed cases |
| `specs/15-bid-model-plan-artifacts/` | this directory |

## Public interfaces

All exported from `src/players/strategies/baseline.ts`:

```ts
export const BASELINE_V1: Readonly<{ trumpBase: 0.1; trumpSpan: 0.9; offAce: 0.75; offKing: 0.4;
  offQueen: 0.2; jitterNoneBelow: 70; jitterMinusBelow: 85 }>;
export class UnsupportedDeckError extends Error {}           // name 'UnsupportedDeckError'
export function roundHalfUp(x: number): number;              // floor(x + 0.5)
export function rankValue(card: Card): number;               // 2..14; throws UnsupportedDeckError
export function winProbability(card: Card, trumpSuit: string | null): number;
export function estimateTricks(hand: readonly Card[], trumpSuit: string | null): number; // est of §7.1
export function fnv1a32(text: string): number;               // unsigned, UTF-8 bytes
export function playMode(gameId: string, handIndex: number, seat: number): 'natural' | 'to-bid';
export function chooseToBidPlay(view: PlayerView, moves: LegalMove[]): LegalMove; // for tree-bid-v1
export const baselineStrategy: AIStrategy;                   // name 'baseline-v1'
export const baselineToBidStrategy: AIStrategy;              // name 'baseline-v1-tobid'
```

How the strategies read the view: `view.yourHand` (also `cardsDealt` = its length at bid time), `view.trumpCard` (null = no trump), `view.gameId`, `view.handIndex`, `view.you`, `view.seats[view.you].bid/tricksWon`, `view.currentTrick` (led suit = `currentTrick[0].card.suit`). A decision is a bid iff `moves[0].move.type === 'bid'`. Both strategies call `rankValue` on every card of `yourHand` first (any non-french-52 card throws).

Features (`src/players/features/bid-features.ts`):

```ts
export const FEATURES_VERSION = 1;
export const FEATURE_NAMES: readonly string[];   // 29 names, spec 7.5 order
export interface BidInput { n_players: number; cards_dealt: number; dealer: number; seat: number;
  trump_card: string | null; your_hand: readonly string[]; bids_so_far: readonly (number | null)[] }
export function bidFeatures(input: BidInput): number[];  // 29 numbers in FEATURE_NAMES order
```

`pos = (seat - dealer - 1) mod n`; no trump => every suit off-suit; `forbidden_bid` = `tricks_unclaimed` for the dealer (`pos == n-1`) when in `0..D`, else -1 (no exempt-card-count logic); suits are the fixed french-52 `S,H,D,C`; non-french cards throw `UnsupportedDeckError` (via `rankValue`).

Generator (`scripts/datagen`), spec 15 delta:

```
pnpm generate-data run ... [--record all|bids]        # default all; manifest.params.record
```

Decision rows: `play_mode` (`natural`|`to-bid`|null) after `strategy`; `baseline-v1` -> `playMode(game_id, hand_index, seat)`, `baseline-v1-tobid` -> `to-bid`, others null. `bids` rows: `decision_type` always `bid`, no `hidden_*`; `step` is still the index among all decisions of the game (gaps in bids mode). Versions: a manifest with a lower schema or generator version is refused by `run` and `validate` (`generate-data: run "<id>" was written by schema <s>/generator <g>; this build needs 2/3`, exit 1, no change). `validate` prints `record: <mode>` on line 2.

## Conventions & invariants

- Bid: exactly one `rng.int(0, 99)` per bid; card play draws no RNG.
- Strength in a trick: trump (200+) > led suit (100+) > other (0+), plus rank value; leading has no led suit, so non-trump cards compare by rank value across suits. Ties go to the first move in `legalMoves`.
- `baseline-v1` behavior is frozen (BR-1501): a change is `baseline-v2`.
- Core purity: `src/players` imports only `src/domain` (`TextEncoder`, `Math.imul` are globals).
- `fnv1a32`: offset 2166136261, prime 16777619, `Math.imul` then `>>> 0`.

## Commands

`pnpm tsx scripts/make-bid-fixtures.ts` (rewrites the fixture; deterministic); `pnpm generate-data run|validate` (see above); `pnpm vitest run tests/unit/datagen` (about 40 s); `pnpm typecheck && pnpm lint && pnpm test` (gate; `pnpm format` fixes prettier); `pnpm vitest run tests/unit/players/baseline.test.ts` (about 45 s, 1,000 games); `pnpm test:sim` (Iterations 6, 10, 11).

## Known gaps

Everything from Iteration 4 on (Python, tree strategy, eval-bids, dataset, model, seating). `docs/` not yet updated (Iteration 11).
