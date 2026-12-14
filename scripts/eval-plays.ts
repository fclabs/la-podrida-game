// Card-play evaluation (`pnpm eval-plays`, spec 17 FR-1750..FR-1754). For each (preset, player
// count) it plays the same seeded games with every seat set to one composite strategy (a baseline
// with the `to-bid-v1` play policy and one with `plan-play-v1`) and prints made-bid rate, points
// per seat per game, the paired differences against the baseline with 95 % intervals, and the
// decision time of the play policy. Usage:
//
//   pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games g]
//                   [--seed-prefix p] [--bid <strategy>] [--baseline <play policy>]
//                   [--candidate <play policy>] [--ablate rules|weights]
//
// Defaults: both presets; players 3,4,5,6 in turn; 1,000 games; prefix `eval-plays`; bid model
// `tree-bid-v1`. `--bid` names the plain bid strategy of the argentina-fidepo composites
// (`<bid>+to-bid-v1` baseline, `<bid>+plan-play-v1` candidate); spain-ludoteka always uses
// `random` (the bid models are french-52 only). `--baseline`/`--candidate` name the play policies
// (defaults `to-bid-v1` and `plan-play-v1`); `--ablate rules|weights` (spec 19 FR-1908) needs
// `--candidate plan-play-v2` and switches that part off (not a gate run). Game i uses
// seed `<prefix>-<i>`. A split-play candidate (`split-play-v1`, `single-play-v1`, spec 20) also
// prints a `trump hands` and a `no-trump hands` line (paired difference of points per seat per hand,
// 95 % CI over games); `--candidate split-play-v1 --baseline plan-play-v1` reads `FR-2041` in the
// gate line and any pair that includes `single-play-v1` prints no gate line (report-only).
// `parseSixPlayerP95(text)` reads the 6-player candidate p95 decision time back from this output. Output is deterministic except the last column (decision ms p50/p95), which
// is the only thing measured with a clock (kept here, never fed back into a choice).
import { pathToFileURL } from 'node:url';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy, PlayPolicy } from '@/src/players/player';
import { createPlanPlayV2Policy } from '@/src/players/policies/plan-play-v2';
import { STRATEGY_NAMES, getPlayPolicy, getStrategy } from '@/src/players/registry';
import { evaluate } from '@/src/score/score-engine';
import { runAiLoop } from '@/src/service/ai-loop';
import { pairedDifference } from './eval-bids';
import { UsageError, parseStrict } from './lib/args';
import { percentile } from './lib/stats';

export const DEFAULT_GAMES = 1000;
export const DEFAULT_SEED_PREFIX = 'eval-plays';
export const DEFAULT_BID = 'tree-bid-v1';
export const DEFAULT_BASELINE = 'to-bid-v1';
export const DEFAULT_CANDIDATE = 'plan-play-v1';
export const ABLATIONS = ['rules', 'weights'] as const;
export type Ablation = (typeof ABLATIONS)[number];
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
  baseline: string = DEFAULT_BASELINE,
  candidate: string = DEFAULT_CANDIDATE,
): { baseline: string; candidate: string } {
  const bidName = preset === 'argentina-fidepo' ? bid : 'random';
  return { baseline: `${bidName}+${baseline}`, candidate: `${bidName}+${candidate}` };
}

/** The play-policy pair of a run and its optional ablation (spec 19 FR-1906, FR-1908). */
export interface PairOptions {
  baseline: string;
  candidate: string;
  ablate?: Ablation;
  /** Collects the effective sample size of every weighted `plan-play-v2` decision of the candidate. */
  ess?: number[];
}

const DEFAULT_PAIR: PairOptions = { baseline: DEFAULT_BASELINE, candidate: DEFAULT_CANDIDATE };

const isDefaultPair = (pair: PairOptions): boolean =>
  pair.baseline === DEFAULT_BASELINE && pair.candidate === DEFAULT_CANDIDATE;

/**
 * The candidate play policy to run. `plan-play-v2` is built with `createPlanPlayV2Policy` so its
 * ESS can be collected (identical decisions to the registered policy) and so ablations exist;
 * every other name comes from the registry.
 */
function candidatePolicy(pair: PairOptions): PlayPolicy | undefined {
  if (pair.candidate !== 'plan-play-v2') return undefined;
  const onEss = pair.ess === undefined ? undefined : (e: number) => void pair.ess?.push(e);
  return createPlanPlayV2Policy({
    rules: pair.ablate === 'rules' ? 'to-bid' : 'v2',
    weights: pair.ablate !== 'weights',
    onEss,
  });
}

const OPTIONS = {
  preset: { type: 'string', choices: PRESETS },
  players: { type: 'integer', min: 3, max: 6 },
  games: { type: 'integer', min: 1, max: 100_000_000, default: DEFAULT_GAMES },
  'seed-prefix': { type: 'string', default: DEFAULT_SEED_PREFIX },
  bid: { type: 'string', default: DEFAULT_BID },
  baseline: { type: 'string', default: DEFAULT_BASELINE },
  candidate: { type: 'string', default: DEFAULT_CANDIDATE },
  ablate: { type: 'string' },
} as const;

/** Per-game results of one composite and the decision times (ms) of its play policy. */
export interface CompositeResult {
  madeRate: number[];
  pointsPerSeat: number[];
  decisionMs: number[];
  /**
   * Per game, the mean over the hands of the regime of the points per seat per hand (spec 20
   * FR-2040); `null` when the game had no hand of that regime. The regime of a hand is its
   * `trumpSuit` (`null` = no-trump).
   */
  regimePoints: { trump: (number | null)[]; noTrump: (number | null)[] };
}

/** Play policies of the split-play family; a candidate of this family prints the regime lines. */
const REGIME_CANDIDATES: readonly string[] = ['split-play-v1', 'single-play-v1'];

/**
 * Splits a composite name into its bid strategy and a timed play policy. Same routing as the
 * registry composite (first legal move a bid -> bid strategy, else the policy, same rng), but the
 * policy call is timed. The clock only reads; nothing it returns reaches a choice.
 */
function timedComposite(name: string, sink: number[], override?: PlayPolicy): AIStrategy {
  const [bidName, playName] = name.split('+');
  const bid = getStrategy(bidName);
  const play: PlayPolicy = override ?? getPlayPolicy(playName);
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
  override?: PlayPolicy,
): CompositeResult {
  const rules = getPreset(preset);
  const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
  }));
  const decisionMs: number[] = [];
  const strategy = timedComposite(name, decisionMs, override);
  const madeRate: number[] = [];
  const pointsPerSeat: number[] = [];
  const regimePoints: CompositeResult['regimePoints'] = { trump: [], noTrump: [] };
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
    const byRegime: Record<'trump' | 'noTrump', number[]> = { trump: [], noTrump: [] };
    board.hands.forEach((hand, k) => {
      const handPoints = mean(hand.perSeat.map((p) => p.points));
      byRegime[state.completedHands[k].trumpSuit === null ? 'noTrump' : 'trump'].push(handPoints);
    });
    regimePoints.trump.push(byRegime.trump.length === 0 ? null : mean(byRegime.trump));
    regimePoints.noTrump.push(byRegime.noTrump.length === 0 ? null : mean(byRegime.noTrump));
  }
  return { madeRate, pointsPerSeat, decisionMs, regimePoints };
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

/** Two decimals, signed, for points per seat per hand (a hand is worth about 10 points). */
function interval2(i: Interval): string {
  const fmt = (v: number): string => {
    const t = v.toFixed(2);
    const z = t === '-0.00' ? '0.00' : t;
    return z.startsWith('-') ? z : `+${z}`;
  };
  return `${fmt(i.mean)} [${fmt(i.low)}, ${fmt(i.high)}]`;
}

/** Result of one (preset, players) cell. */
export interface Cell {
  preset: EvalPreset;
  players: number;
  games: number;
  baseline: CompositeResult;
  candidate: CompositeResult;
  /** The composite names played. */
  names: { baseline: string; candidate: string };
  /** The ablation switched on in the candidate, if any. */
  ablate?: Ablation;
  madeDiff: Interval;
  pointsDiff: Interval;
  /** Paired difference of points per seat per hand by regime; only for a split-play candidate. */
  regimeDiff?: { trump: Interval; noTrump: Interval };
}

/** Paired difference over the games in which both composites had a hand of the regime. */
function regimeDifference(
  candidate: readonly (number | null)[],
  baseline: readonly (number | null)[],
): Interval {
  const c: number[] = [];
  const b: number[] = [];
  candidate.forEach((value, i) => {
    const other = baseline[i];
    if (value !== null && other !== null) {
      c.push(value);
      b.push(other);
    }
  });
  return pairedDifference(c, b);
}

export function playCell(
  preset: EvalPreset,
  players: number,
  games: number,
  seedPrefix: string,
  bid: string = DEFAULT_BID,
  pair: PairOptions = DEFAULT_PAIR,
): Cell {
  const names = compositesFor(preset, bid, pair.baseline, pair.candidate);
  const baseline = playComposite(preset, names.baseline, players, games, seedPrefix);
  const candidate = playComposite(
    preset,
    names.candidate,
    players,
    games,
    seedPrefix,
    candidatePolicy(pair),
  );
  return {
    ...(pair.ablate === undefined ? {} : { ablate: pair.ablate }),
    preset,
    players,
    games,
    baseline,
    candidate,
    names,
    madeDiff: pairedDifference(candidate.madeRate, baseline.madeRate),
    pointsDiff: pairedDifference(candidate.pointsPerSeat, baseline.pointsPerSeat),
    ...(REGIME_CANDIDATES.includes(pair.candidate)
      ? {
          regimeDiff: {
            trump: regimeDifference(candidate.regimePoints.trump, baseline.regimePoints.trump),
            noTrump: regimeDifference(
              candidate.regimePoints.noTrump,
              baseline.regimePoints.noTrump,
            ),
          },
        }
      : {}),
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
  // 26 columns, or one more than the longest name (`tree-bid-v3+single-play-v1` is 26 characters).
  const width = Math.max(26, names.baseline.length + 1, names.candidate.length + 1);
  const head = [
    'composite'.padEnd(width),
    'made-bid'.padEnd(11),
    'pts/seat/game'.padEnd(16),
    'made-bid diff (95% CI)'.padEnd(26),
    'points diff (95% CI)'.padEnd(26),
    'decision ms p50/p95',
  ].join('');
  const row = (name: string, r: CompositeResult, diffs: [string, string]): string =>
    [
      name.padEnd(width),
      `${oneDecimal(mean(r.madeRate) * 100)} %`.padEnd(11),
      oneDecimal(mean(r.pointsPerSeat)).padEnd(16),
      diffs[0].padEnd(26),
      diffs[1].padEnd(26),
      timing(r.decisionMs),
    ].join('');
  const regimeLine = (label: string, i: Interval): string =>
    `${label}: points/seat/hand diff (95% CI) ${interval2(i)}`;
  return [
    `preset: ${cell.preset}  players: ${cell.players}  games: ${cell.games}  baseline: ${names.baseline}` +
      (cell.ablate === undefined ? '' : `  ablate: ${cell.ablate}`),
    head,
    row(names.baseline, cell.baseline, ['—', '—']),
    row(names.candidate, cell.candidate, [
      `${interval(cell.madeDiff, 100).replace(' [', ' pp [')}`,
      interval(cell.pointsDiff),
    ]),
    ...(cell.regimeDiff === undefined
      ? []
      : [
          regimeLine('trump hands', cell.regimeDiff.trump),
          regimeLine('no-trump hands', cell.regimeDiff.noTrump),
        ]),
  ].join('\n');
}

/**
 * Verdict lines for the cells that ran. The default pair keeps the spec 17 text (`FR-1751`, plus
 * the `FR-1753` line); another pair reads `FR-1906` and has no FR-1753 line; an ablation prints
 * `gate: not evaluated (ablation)`. The criterion is the same: every count has the lower end of the
 * points-difference interval > 0 and a made-bid point estimate >= 0.
 */
export function verdict(
  cells: readonly Cell[],
  bid: string = DEFAULT_BID,
  pair: PairOptions = DEFAULT_PAIR,
): string[] {
  const tag = bid === DEFAULT_BID ? '' : ` [bid: ${bid}]`;
  if (pair.ablate !== undefined) return [`gate: not evaluated (ablation)${tag}`];
  // single-play-v1 is evidence only (spec 20 FR-2042): a pair that includes it has no gate line.
  if (pair.baseline === 'single-play-v1' || pair.candidate === 'single-play-v1') return [];
  const rule = isDefaultPair(pair)
    ? 'FR-1751'
    : pair.candidate === 'split-play-v1'
      ? 'FR-2041'
      : 'FR-1906';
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
        ? `gate: met (${rule})${tag}`
        : `gate: not met (${rule}; failing: ${failing.join(', ')})${tag}`,
    );
  }
  if (rule !== 'FR-1751') return lines;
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

/**
 * The 6-player decision time the seating gate reads (spec 20 R-035, NFR-2001): the p95 in ms of
 * the CANDIDATE row (last row of the block) of the `argentina-fidepo` `players: 6` block, column
 * `decision ms p50/p95`. `null` when the text has no such block or row (e.g. a partial run).
 */
export function parseSixPlayerP95(text: string): number | null {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => /^preset: argentina-fidepo {2}players: 6 /.test(l));
  if (at < 0) return null;
  const match = /(\d+\.\d\d) \/ (\d+\.\d\d)$/.exec(lines[at + 3] ?? '');
  return match === null ? null : Number(match[2]);
}

/** `ess: <mean to 1 decimal>` over the collected weighted decisions, `ess: n/a` when none. */
export function essLine(ess: readonly number[]): string {
  return ess.length === 0 ? 'ess: n/a' : `ess: ${oneDecimal(mean(ess))}`;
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
  for (const name of [options.baseline, options.candidate]) {
    try {
      getPlayPolicy(name);
    } catch {
      io.stderr(`eval-plays: unknown play policy ${name}\n`);
      return 1;
    }
  }
  const ablate = options.ablate;
  if (
    ablate !== undefined &&
    (!(ABLATIONS as readonly string[]).includes(ablate) || options.candidate !== 'plan-play-v2')
  ) {
    io.stderr('eval-plays: --ablate must be rules or weights and needs --candidate plan-play-v2\n');
    return 1;
  }
  const pair: PairOptions = {
    baseline: options.baseline,
    candidate: options.candidate,
    ...(ablate === undefined ? {} : { ablate: ablate as Ablation }),
    ess: [],
  };
  const presets: readonly EvalPreset[] =
    options.preset === undefined ? PRESETS : [options.preset as EvalPreset];
  const counts = options.players === undefined ? PLAYER_COUNTS : [options.players];
  try {
    const cells: Cell[] = [];
    for (const preset of presets) {
      for (const players of counts) {
        const cell = playCell(preset, players, options.games, options['seed-prefix'], bid, pair);
        cells.push(cell);
        io.stdout(formatCell(cell) + '\n\n');
      }
    }
    const lines = verdict(cells, bid, pair);
    if (options.candidate === 'plan-play-v2') {
      lines.push(pair.ablate === 'weights' ? 'ess: n/a' : essLine(pair.ess ?? []));
    }
    if (lines.length > 0) io.stdout(lines.join('\n') + '\n');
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
