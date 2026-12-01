// Card-play evaluation (`pnpm eval-plays`, spec 17 FR-1750..FR-1754). For each (preset, player
// count) it plays the same seeded games with every seat set to one composite strategy (a baseline
// with the `to-bid-v1` play policy and one with `plan-play-v1`) and prints made-bid rate, points
// per seat per game, the paired differences against the baseline with 95 % intervals, and the
// decision time of the play policy. Usage:
//
//   pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games g]
//                   [--seed-prefix p] [--bid <strategy>]
//
// Defaults: both presets; players 3,4,5,6 in turn; 1,000 games; prefix `eval-plays`; bid model
// `tree-bid-v1`. `--bid` names the plain bid strategy of the argentina-fidepo composites
// (`<bid>+to-bid-v1` baseline, `<bid>+plan-play-v1` candidate); spain-ludoteka always uses
// `random` (the bid models are french-52 only). Game i uses
// seed `<prefix>-<i>`. Output is deterministic except the last column (decision ms p50/p95), which
// is the only thing measured with a clock (kept here, never fed back into a choice).
import { pathToFileURL } from 'node:url';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy, PlayPolicy } from '@/src/players/player';
import { STRATEGY_NAMES, getPlayPolicy, getStrategy } from '@/src/players/registry';
import { evaluate } from '@/src/score/score-engine';
import { runAiLoop } from '@/src/service/ai-loop';
import { pairedDifference } from './eval-bids';
import { UsageError, parseStrict } from './lib/args';
import { percentile } from './lib/stats';

export const DEFAULT_GAMES = 1000;
export const DEFAULT_SEED_PREFIX = 'eval-plays';
export const DEFAULT_BID = 'tree-bid-v1';
export const PLAYER_COUNTS = [3, 4, 5, 6] as const;
export const PRESETS = ['argentina-fidepo', 'spain-ludoteka'] as const;
export type EvalPreset = (typeof PRESETS)[number];

/**
 * Baseline and candidate composite per preset. The bid models are french-52 only (FR-1555), so
 * `bid` applies to argentina-fidepo and spain-ludoteka keeps `random`.
 */
export function compositesFor(
  preset: EvalPreset,
  bid: string = DEFAULT_BID,
): { baseline: string; candidate: string } {
  const bidName = preset === 'argentina-fidepo' ? bid : 'random';
  return { baseline: `${bidName}+to-bid-v1`, candidate: `${bidName}+plan-play-v1` };
}

const OPTIONS = {
  preset: { type: 'string', choices: PRESETS },
  players: { type: 'integer', min: 3, max: 6 },
  games: { type: 'integer', min: 1, max: 100_000_000, default: DEFAULT_GAMES },
  'seed-prefix': { type: 'string', default: DEFAULT_SEED_PREFIX },
  bid: { type: 'string', default: DEFAULT_BID },
} as const;

/** Per-game results of one composite and the decision times (ms) of its play policy. */
export interface CompositeResult {
  madeRate: number[];
  pointsPerSeat: number[];
  decisionMs: number[];
}

/**
 * Splits a composite name into its bid strategy and a timed play policy. Same routing as the
 * registry composite (first legal move a bid -> bid strategy, else the policy, same rng), but the
 * policy call is timed. The clock only reads; nothing it returns reaches a choice.
 */
function timedComposite(name: string, sink: number[]): AIStrategy {
  const [bidName, playName] = name.split('+');
  const bid = getStrategy(bidName);
  const play: PlayPolicy = getPlayPolicy(playName);
  return {
    name,
    choose(view, moves, rng, knowledge) {
      if (moves.length > 0 && moves[0].move.type === 'bid') {
        return bid.choose(view, moves, rng, knowledge);
      }
      if (knowledge === undefined) throw new Error(`"${name}" needs PlayKnowledge`);
      const start = performance.now();
      const chosen = play.choose(view, moves, rng, knowledge);
      sink.push(performance.now() - start);
      return chosen;
    },
  };
}

/** Plays `games` seeded all-AI games with every seat on the composite `name`. */
export function playComposite(
  preset: EvalPreset,
  name: string,
  players: number,
  games: number,
  seedPrefix: string,
): CompositeResult {
  const rules = getPreset(preset);
  const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
  }));
  const decisionMs: number[] = [];
  const strategy = timedComposite(name, decisionMs);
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
  return { madeRate, pointsPerSeat, decisionMs };
}

const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

/** One decimal, never `-0.0`. */
function oneDecimal(value: number): string {
  const text = value.toFixed(1);
  return text === '-0.0' ? '0.0' : text;
}

function signed(value: number): string {
  const text = oneDecimal(value);
  return text.startsWith('-') ? text : `+${text}`;
}

type Interval = { mean: number; low: number; high: number };

const interval = (i: Interval, scale = 1): string =>
  `${signed(i.mean * scale)} [${signed(i.low * scale)}, ${signed(i.high * scale)}]`;

/** Result of one (preset, players) cell. */
export interface Cell {
  preset: EvalPreset;
  players: number;
  games: number;
  baseline: CompositeResult;
  candidate: CompositeResult;
  /** The composite names played. */
  names: { baseline: string; candidate: string };
  madeDiff: Interval;
  pointsDiff: Interval;
}

export function playCell(
  preset: EvalPreset,
  players: number,
  games: number,
  seedPrefix: string,
  bid: string = DEFAULT_BID,
): Cell {
  const names = compositesFor(preset, bid);
  const baseline = playComposite(preset, names.baseline, players, games, seedPrefix);
  const candidate = playComposite(preset, names.candidate, players, games, seedPrefix);
  return {
    preset,
    players,
    games,
    baseline,
    candidate,
    names,
    madeDiff: pairedDifference(candidate.madeRate, baseline.madeRate),
    pointsDiff: pairedDifference(candidate.pointsPerSeat, baseline.pointsPerSeat),
  };
}

function timing(ms: readonly number[]): string {
  const sorted = [...ms].sort((a, b) => a - b);
  if (sorted.length === 0) return '0.00 / 0.00';
  return `${percentile(sorted, 50).toFixed(2)} / ${percentile(sorted, 95).toFixed(2)}`;
}

/** The §7.4 block of one cell. The decision-time column is last so it can be masked in diffs. */
export function formatCell(cell: Cell): string {
  const names = cell.names;
  const head = [
    'composite'.padEnd(26),
    'made-bid'.padEnd(11),
    'pts/seat/game'.padEnd(16),
    'made-bid diff (95% CI)'.padEnd(26),
    'points diff (95% CI)'.padEnd(26),
    'decision ms p50/p95',
  ].join('');
  const row = (name: string, r: CompositeResult, diffs: [string, string]): string =>
    [
      name.padEnd(26),
      `${oneDecimal(mean(r.madeRate) * 100)} %`.padEnd(11),
      oneDecimal(mean(r.pointsPerSeat)).padEnd(16),
      diffs[0].padEnd(26),
      diffs[1].padEnd(26),
      timing(r.decisionMs),
    ].join('');
  return [
    `preset: ${cell.preset}  players: ${cell.players}  games: ${cell.games}  baseline: ${names.baseline}`,
    head,
    row(names.baseline, cell.baseline, ['—', '—']),
    row(names.candidate, cell.candidate, [
      `${interval(cell.madeDiff, 100).replace(' [', ' pp [')}`,
      interval(cell.pointsDiff),
    ]),
  ].join('\n');
}

/** FR-1751 and FR-1753 verdict lines for the cells that ran. */
export function verdict(cells: readonly Cell[], bid: string = DEFAULT_BID): string[] {
  const tag = bid === DEFAULT_BID ? '' : ` [bid: ${bid}]`;
  const arg = cells.filter((c) => c.preset === 'argentina-fidepo');
  const complete = PLAYER_COUNTS.every((n) => arg.some((c) => c.players === n));
  const lines: string[] = [];
  if (!complete) {
    lines.push(`gate: not evaluated (partial run)${tag}`);
  } else {
    const failing = arg
      .filter((c) => !(c.pointsDiff.low > 0 && c.madeDiff.mean >= 0))
      .map((c) => `${c.players}p`);
    lines.push(
      failing.length === 0
        ? `gate: met (FR-1751)${tag}`
        : `gate: not met (FR-1751; failing: ${failing.join(', ')})${tag}`,
    );
  }
  const five = arg.find((c) => c.players === 5);
  if (five === undefined) {
    lines.push(`FR-1753 (5 players made-bid diff >= +1.5 pp): not evaluated${tag}`);
  } else {
    const pp = five.madeDiff.mean * 100;
    lines.push(
      `FR-1753 (5 players made-bid diff >= +1.5 pp): ${pp >= 1.5 ? 'met' : 'not met'} (${signed(pp)} pp)${tag}`,
    );
  }
  return lines;
}

export interface CliIo {
  stdout(text: string): void;
  stderr(text: string): void;
}

/** Runs the CLI; returns the exit code. Arguments are fully validated before any output. */
export function runCli(args: readonly string[], io: CliIo): number {
  let options: ReturnType<typeof parseStrict<typeof OPTIONS>>;
  try {
    options = parseStrict(args, OPTIONS);
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    io.stderr(`eval-plays: ${message}\n`);
    return 1;
  }
  const bid = options.bid;
  if (!STRATEGY_NAMES.includes(bid)) {
    io.stderr(`eval-plays: --bid must be one of: ${STRATEGY_NAMES.join(', ')}\n`);
    return 1;
  }
  const presets: readonly EvalPreset[] =
    options.preset === undefined ? PRESETS : [options.preset as EvalPreset];
  const counts = options.players === undefined ? PLAYER_COUNTS : [options.players];
  try {
    const cells: Cell[] = [];
    for (const preset of presets) {
      for (const players of counts) {
        const cell = playCell(preset, players, options.games, options['seed-prefix'], bid);
        cells.push(cell);
        io.stdout(formatCell(cell) + '\n\n');
      }
    }
    io.stdout(verdict(cells, bid).join('\n') + '\n');
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    io.stderr(`eval-plays: ${message}\n`);
    return 1;
  }
}

export { UsageError };

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = runCli(process.argv.slice(2), {
    stdout: (t) => void process.stdout.write(t),
    stderr: (t) => void process.stderr.write(t),
  });
}
