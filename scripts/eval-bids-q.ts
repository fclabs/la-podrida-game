// Evaluation of the Q bid model (`pnpm eval-bids-q`). For each player count it plays seeded games
// in `argentina-fidepo`: (a) every seat `tree-bid-v2` vs every seat `tree-bid-v1` vs every seat
// `baseline-v1-tobid` (made-bid rate and points per seat), and (b) a mixed table where the seats
// alternate between `tree-bid-v2` and `tree-bid-v1` (the seat parity flips every game), reporting
// the points of v2 minus v1 per seat per game with a 95 % interval. Usage:
//
//   pnpm eval-bids-q --model <q-model.json> [--players 3..6] [--games g] [--seed-prefix p]
//
// Pair mode (spec 18 FR-1808): `--baseline <name> --candidate <name>` plays only the mixed table
// candidate − baseline per player count and prints the gate verdict:
//
//   pnpm eval-bids-q --baseline tree-bid-v3+plan-play-v1 --candidate tree-bid-v4+plan-play-v1
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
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
  baseline: { type: 'string' },
  candidate: { type: 'string' },
} as const;

const GATE_COUNTS = [3, 4, 5, 6] as const;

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

/**
 * Mixed table: seats alternate between `a` and `b`, parity flipping every game. Seats are told apart
 * by index (never by strategy object), so `a === b` still works.
 */
function mixed(a: AIStrategy, b: AIStrategy, players: number, games: number, prefix: string) {
  const diff: number[] = [];
  const madeDiff: number[] = [];
  const madeA: number[] = [];
  const madeB: number[] = [];
  for (let g = 0; g < games; g++) {
    const flip = g % 2;
    const isA = (s: number): boolean => (s + flip) % 2 === 0;
    const strategies = Array.from({ length: players }, (_, s) => (isA(s) ? a : b));
    const r = play(strategies, g, `${prefix}-${g}`);
    const idxA = strategies.flatMap((_, i) => (isA(i) ? [i] : []));
    const idxB = strategies.flatMap((_, i) => (isA(i) ? [] : [i]));
    diff.push(mean(idxA.map((i) => r[i])) - mean(idxB.map((i) => r[i])));
    const ma = mean(idxA.map((i) => r.made[i]));
    const mb = mean(idxB.map((i) => r.made[i]));
    madeDiff.push(ma - mb);
    madeA.push(ma);
    madeB.push(mb);
  }
  return {
    points: interval(diff),
    made: interval(madeDiff.map((d) => d * 100)),
    madeA: mean(madeA) * 100,
    madeB: mean(madeB) * 100,
  };
}

const f1 = (v: number): string => v.toFixed(1);
const s1 = (v: number): string => (v >= 0 ? `+${f1(v)}` : f1(v));

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

/** Resolves a strategy name; `getStrategy` by default, replaceable in tests. */
export type Resolve = (name: string) => AIStrategy;

/** The `<P>` of a composite name `<bid>+<P>` and its bid part, or `undefined` for a plain name. */
function splitComposite(name: string): { bid: string; play: string } | undefined {
  const i = name.indexOf('+');
  return i < 0 ? undefined : { bid: name.slice(0, i), play: name.slice(i + 1) };
}

function runPair(
  o: { players?: number; games: number; 'seed-prefix': string },
  baselineName: string,
  candidateName: string,
  resolve: Resolve,
  io: CliIo,
): void {
  const baseline = resolve(baselineName);
  const candidate = resolve(candidateName);
  const counts = o.players === undefined ? [...GATE_COUNTS] : [o.players];
  const prefix = o['seed-prefix'];
  const failing: string[] = [];
  for (const n of counts) {
    io.stdout(
      `eval-bids-q: players ${n}  games ${o.games}  seed-prefix ${prefix}  candidate ${candidateName}  baseline ${baselineName}\n`,
    );
    const m = mixed(candidate, baseline, n, o.games, prefix);
    io.stdout(
      `  made-bid candidate ${f1(m.madeA)}%  baseline ${f1(m.madeB)}%  diff ${s1(m.made.mean)} pp [${s1(m.made.low)}, ${s1(m.made.high)}]\n`,
    );
    io.stdout(
      `  points/seat/game candidate − baseline ${s1(m.points.mean)} [${s1(m.points.low)}, ${s1(m.points.high)}]\n`,
    );
    const pass = m.points.low > 0 && m.made.mean >= 0;
    io.stdout(`  ${n}p: ${pass ? 'pass' : 'fail'}\n\n`);
    if (!pass) failing.push(`${n}p`);
  }
  // Baseline mismatches are not checked; a plain-name candidate has no composite to compare.
  let mismatch = false;
  const parts = splitComposite(candidateName);
  if (parts !== undefined) {
    const modelPolicy = resolve(parts.bid).playPolicy;
    if (modelPolicy !== undefined && modelPolicy !== parts.play) {
      mismatch = true;
      io.stdout(`play-policy mismatch: model ${modelPolicy}, composite ${parts.play}\n`);
    }
  }
  const complete = GATE_COUNTS.every((c) => counts.includes(c));
  if (mismatch) io.stdout('gate: not met (play-policy mismatch)\n');
  else if (!complete) io.stdout('gate: not evaluated (partial run)\n');
  else if (failing.length > 0) io.stdout(`gate: not met (failing: ${failing.join(', ')})\n`);
  else io.stdout('gate: met\n');
}

/** Runs the CLI; returns the exit code. `resolve` is injectable for tests. */
export function runCli(argv: readonly string[], io: CliIo, resolve: Resolve = getStrategy): number {
  try {
    const o = parseStrict(argv, OPTIONS);
    if ((o.baseline === undefined) !== (o.candidate === undefined)) {
      throw new UsageError('--baseline and --candidate must be given together');
    }
    if (o.baseline !== undefined && o.candidate !== undefined) {
      for (const name of [o.baseline, o.candidate]) {
        try {
          resolve(name);
        } catch {
          io.stderr(`eval-bids-q: unknown strategy ${name}\n`);
          return 1;
        }
      }
      runPair(o, o.baseline, o.candidate, resolve, io);
      return 0;
    }
    if (o.model === undefined) throw new UsageError('--model is required');
    const v2 = createQBidStrategy(
      parseBidQModel(JSON.parse(readFileSync(path.resolve(o.model), 'utf8'))),
    );
    const v1 = getStrategy('tree-bid-v1');
    const counts = o.players === undefined ? [3, 4, 5, 6] : [o.players];
    for (const n of counts) {
      const prefix = o['seed-prefix'];
      io.stdout(`eval-bids-q: players ${n}  games ${o.games}  seed-prefix ${prefix}\n`);
      for (const s of [baselineToBidStrategy, v1, v2]) {
        const r = homogeneous(s, n, o.games, prefix);
        io.stdout(
          `${(s.name + ':').padEnd(19)} made-bid ${f1(r.made)}%  points/seat/game ${f1(r.points)}\n`,
        );
      }
      const m = mixed(v2, v1, n, o.games, prefix);
      io.stdout(
        `mixed table v2 − v1: points/seat/game ${s1(m.points.mean)} [${s1(m.points.low)}, ${s1(m.points.high)}]  made-bid ${s1(m.made.mean)} pp [${s1(m.made.low)}, ${s1(m.made.high)}]\n\n`,
      );
    }
    return 0;
  } catch (e) {
    io.stderr(`eval-bids-q: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runCli(process.argv.slice(2), {
    stdout: (t) => void process.stdout.write(t),
    stderr: (t) => void process.stderr.write(t),
  });
}
