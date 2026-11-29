// Bid-quality evaluation (`pnpm eval-bids`, spec 15 FR-1560..FR-1564). For each player count it
// plays the same seeded games three times with `argentina-fidepo` (all `random`, all
// `baseline-v1-tobid`, all `tree-bid-v1`) and prints made-bid rate, points per seat per game and
// the paired made-bid difference tree minus baseline with a 95 % interval. Usage:
//
//   pnpm eval-bids [--players 3..6] [--games g] [--seed-prefix p] [--model <path>]
//
// Defaults: players 3,4,5,6 in turn; 5,000 games; prefix `eval-bids`; model
// `src/players/models/bid-tree-v1.json`. Game i uses seed `<prefix>-<i>`. Output is deterministic.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { parseBidTreeModel } from '@/src/players/models/bid-tree-model';
import type { AIStrategy } from '@/src/players/player';
import { randomStrategy } from '@/src/players/strategies/random';
import { baselineToBidStrategy } from '@/src/players/strategies/baseline';
import { createTreeBidStrategy } from '@/src/players/strategies/tree-bid';
import { evaluate } from '@/src/score/score-engine';
import { runAiLoop } from '@/src/service/ai-loop';
import { UsageError, parseStrict } from './lib/args';

export const DEFAULT_GAMES = 5000;
export const DEFAULT_SEED_PREFIX = 'eval-bids';
export const PLAYER_COUNTS = [3, 4, 5, 6] as const;
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DEFAULT_MODEL_PATH = path.join(REPO_ROOT, 'src/players/models/bid-tree-v1.json');

const OPTIONS = {
  players: { type: 'integer', min: 0, max: 1_000_000 },
  games: { type: 'integer', min: 1, max: 100_000_000, default: DEFAULT_GAMES },
  'seed-prefix': { type: 'string', default: DEFAULT_SEED_PREFIX },
  model: { type: 'string' },
} as const;

/** Per-game results of one table: made-bid rate and points per seat. */
export interface TableResult {
  madeRate: number[];
  pointsPerSeat: number[];
}

/** One decimal, never `-0.0`. */
function oneDecimal(value: number): string {
  const text = value.toFixed(1);
  return text === '-0.0' ? '0.0' : text;
}

function signed(value: number): string {
  const text = oneDecimal(value);
  return text.startsWith('-') ? text : `+${text}`;
}

/** Plays `games` seeded all-AI games with every seat on `strategy`. */
export function playTable(
  strategy: AIStrategy,
  players: number,
  games: number,
  seedPrefix: string,
): TableResult {
  const rules = getPreset('argentina-fidepo');
  const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
  }));
  const madeRate: number[] = [];
  const pointsPerSeat: number[] = [];
  for (let i = 0; i < games; i += 1) {
    const seed = `${seedPrefix}-${i}`;
    const start = createGame({ gameId: 'eval', rules, seats, seed });
    const bots = seats.map((s) => createAiPlayer(s.seat, s.name, strategy));
    const { state } = runAiLoop(start.state, bots);
    if (state.phase !== 'game-over') {
      throw new Error(`game ${seed} stopped in phase "${state.phase}" before game over`);
    }
    const board = evaluate(state);
    let made = 0;
    let points = 0;
    for (let seat = 0; seat < players; seat += 1) {
      made += board.madeCount[seat];
      points += board.totals[seat];
    }
    madeRate.push(made / (board.hands.length * players));
    pointsPerSeat.push(points / players);
  }
  return { madeRate, pointsPerSeat };
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Mean and 95 % interval (mean +- 1.96 standard errors, sample sd) of `tree - base` per game. */
export function pairedDifference(
  tree: readonly number[],
  base: readonly number[],
): { mean: number; low: number; high: number } {
  const diffs = tree.map((t, i) => t - base[i]);
  const m = mean(diffs);
  const n = diffs.length;
  const variance = n > 1 ? diffs.reduce((a, d) => a + (d - m) ** 2, 0) / (n - 1) : 0;
  const se = Math.sqrt(variance / n);
  return { mean: m, low: m - 1.96 * se, high: m + 1.96 * se };
}

function line(label: string, t: TableResult): string {
  return `${`${label}:`.padEnd(19)} made-bid ${oneDecimal(mean(t.madeRate) * 100)}%  points/seat/game ${oneDecimal(mean(t.pointsPerSeat))}`;
}

/** The §7.8 block for one player count. */
export function evalBlock(
  players: number,
  games: number,
  seedPrefix: string,
  treeStrategy: AIStrategy,
): string {
  const random = playTable(randomStrategy, players, games, seedPrefix);
  const base = playTable(baselineToBidStrategy, players, games, seedPrefix);
  const tree = playTable(treeStrategy, players, games, seedPrefix);
  const d = pairedDifference(tree.madeRate, base.madeRate);
  return [
    `eval-bids: players ${players}  games ${games}  seed-prefix ${seedPrefix}`,
    line('random', random),
    line('baseline-v1-tobid', base),
    line('tree-bid-v1', tree),
    `tree-bid-v1 − baseline-v1-tobid: made-bid ${signed(d.mean * 100)} pp  95% CI [${signed(d.low * 100)}, ${signed(d.high * 100)}]`,
  ].join('\n');
}

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

/** Runs the CLI; returns the exit code. Stdout is written only after every table is played. */
export function runCli(args: readonly string[], io: CliIo): number {
  try {
    const options = parseStrict(args, OPTIONS);
    const { players, games } = options;
    const seedPrefix = options['seed-prefix'];
    if (players !== undefined && !(PLAYER_COUNTS as readonly number[]).includes(players)) {
      throw new UsageError('--players must be 3..6');
    }
    const modelPath =
      options.model !== undefined ? path.resolve(options.model) : DEFAULT_MODEL_PATH;
    if (!existsSync(modelPath)) {
      throw new UsageError(`model not found: ${options.model ?? modelPath}`);
    }
    const model = parseBidTreeModel(JSON.parse(readFileSync(modelPath, 'utf8')));
    const strategy = createTreeBidStrategy(model);
    const counts = players === undefined ? PLAYER_COUNTS : [players];
    const blocks = counts.map((n) => evalBlock(n, games, seedPrefix, strategy));
    io.stdout(blocks.join('\n\n') + '\n');
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    io.stderr(`eval-bids: ${message}\n`);
    return 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runCli(process.argv.slice(2), {
    stdout: (t) => void process.stdout.write(t),
    stderr: (t) => void process.stderr.write(t),
  });
}
