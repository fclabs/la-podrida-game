// Evaluation of the Q bid model (`pnpm eval-bids-q`). For each player count it plays seeded games
// in `argentina-fidepo`: (a) every seat `tree-bid-v2` vs every seat `tree-bid-v1` vs every seat
// `baseline-v1-tobid` (made-bid rate and points per seat), and (b) a mixed table where the seats
// alternate between `tree-bid-v2` and `tree-bid-v1` (the seat parity flips every game), reporting
// the points of v2 minus v1 per seat per game with a 95 % interval. Usage:
//
//   pnpm eval-bids-q --model <q-model.json> [--players 3..6] [--games g] [--seed-prefix p]
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { parseBidQModel } from '@/src/players/models/bid-q-model';
import type { AIStrategy } from '@/src/players/player';
import { baselineToBidStrategy } from '@/src/players/strategies/baseline';
import { createQBidStrategy } from '@/src/players/strategies/q-bid';
import { getStrategy } from '@/src/players/registry';
import { evaluate } from '@/src/score/score-engine';
import { runAiLoop } from '@/src/service/ai-loop';
import { UsageError, parseStrict } from './lib/args';

const OPTIONS = {
  players: { type: 'integer', min: 0, max: 1_000_000 },
  games: { type: 'integer', min: 1, max: 100_000_000, default: 2000 },
  'seed-prefix': { type: 'string', default: 'eval-q' },
  model: { type: 'string' },
} as const;

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

function interval(xs: readonly number[]): { mean: number; low: number; high: number } {
  const m = mean(xs);
  const n = xs.length;
  const v = n > 1 ? xs.reduce((a, d) => a + (d - m) ** 2, 0) / (n - 1) : 0;
  const se = Math.sqrt(v / n);
  return { mean: m, low: m - 1.96 * se, high: m + 1.96 * se };
}

interface Played {
  madeRate: number[][]; // per game, per seat
  points: number[][];
}

function play(
  strategies: AIStrategy[],
  game: number,
  seed: string,
): Played['points'][number] & {
  made: number[];
} {
  const players = strategies.length;
  const seats: SeatInfo[] = strategies.map((_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
  }));
  const start = createGame({ gameId: 'eval', rules: getPreset('argentina-fidepo'), seats, seed });
  const bots = seats.map((s) => createAiPlayer(s.seat, s.name, strategies[s.seat]));
  const { state } = runAiLoop(start.state, bots);
  if (state.phase !== 'game-over') throw new Error(`game ${game} stopped early`);
  const board = evaluate(state);
  const made = Array.from({ length: players }, (_, s) => board.madeCount[s] / board.hands.length);
  const out = Array.from({ length: players }, (_, s) => board.totals[s]) as number[] & {
    made: number[];
  };
  out.made = made;
  return out;
}

function homogeneous(strategy: AIStrategy, players: number, games: number, prefix: string) {
  const made: number[] = [];
  const pts: number[] = [];
  for (let g = 0; g < games; g++) {
    const r = play(
      Array.from({ length: players }, () => strategy),
      g,
      `${prefix}-${g}`,
    );
    made.push(mean(r.made));
    pts.push(mean(r));
  }
  return { made: mean(made) * 100, points: mean(pts) };
}

function mixed(a: AIStrategy, b: AIStrategy, players: number, games: number, prefix: string) {
  const diff: number[] = [];
  const madeDiff: number[] = [];
  for (let g = 0; g < games; g++) {
    const flip = g % 2;
    const strategies = Array.from({ length: players }, (_, s) => ((s + flip) % 2 === 0 ? a : b));
    const r = play(strategies, g, `${prefix}-${g}`);
    const idxA = strategies.flatMap((s, i) => (s === a ? [i] : []));
    const idxB = strategies.flatMap((s, i) => (s === b ? [i] : []));
    diff.push(mean(idxA.map((i) => r[i])) - mean(idxB.map((i) => r[i])));
    madeDiff.push(mean(idxA.map((i) => r.made[i])) - mean(idxB.map((i) => r.made[i])));
  }
  return { points: interval(diff), made: interval(madeDiff.map((d) => d * 100)) };
}

const f1 = (v: number): string => v.toFixed(1);
const s1 = (v: number): string => (v >= 0 ? `+${f1(v)}` : f1(v));

function main(): number {
  try {
    const o = parseStrict(process.argv.slice(2), OPTIONS);
    if (o.model === undefined) throw new UsageError('--model is required');
    const v2 = createQBidStrategy(
      parseBidQModel(JSON.parse(readFileSync(path.resolve(o.model), 'utf8'))),
    );
    const v1 = getStrategy('tree-bid-v1');
    const counts = o.players === undefined ? [3, 4, 5, 6] : [o.players];
    for (const n of counts) {
      const prefix = o['seed-prefix'];
      console.log(`eval-bids-q: players ${n}  games ${o.games}  seed-prefix ${prefix}`);
      for (const s of [baselineToBidStrategy, v1, v2]) {
        const r = homogeneous(s, n, o.games, prefix);
        console.log(
          `${(s.name + ':').padEnd(19)} made-bid ${f1(r.made)}%  points/seat/game ${f1(r.points)}`,
        );
      }
      const m = mixed(v2, v1, n, o.games, prefix);
      console.log(
        `mixed table v2 − v1: points/seat/game ${s1(m.points.mean)} [${s1(m.points.low)}, ${s1(m.points.high)}]  made-bid ${s1(m.made.mean)} pp [${s1(m.made.low)}, ${s1(m.made.high)}]`,
      );
      console.log('');
    }
    return 0;
  } catch (e) {
    console.error(`eval-bids-q: ${e instanceof Error ? e.message : String(e)}`);
    return 1;
  }
}

process.exitCode = main();
