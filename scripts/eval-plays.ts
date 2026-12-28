// Card-play evaluation (`pnpm eval-plays`, spec 17 FR-1750..FR-1754). For each (preset, player
// count) it plays the same seeded games with every seat set to one composite strategy (a baseline
// with the `to-bid-v1` play policy and one with `plan-play-v1`) and prints made-bid rate, points
// per seat per game, the paired differences against the baseline with 95 % intervals, and the
// decision time of the play policy. Usage:
//
//   pnpm eval-plays [--preset argentina-fidepo|spain-ludoteka] [--players 3..6] [--games g]
//                   [--seed-prefix p] [--bid <strategy>] [--baseline <play policy>]
//                   [--candidate <play policy>] [--ablate rules|weights]
//                   [--mode whole-table|head-to-head] [--workers W]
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
//
// `--mode head-to-head` (spec 22 FR-2210..2213; needs `--preset argentina-fidepo`, no `--ablate`)
// plays game i twice on the same deals: every seat on `<bid>+<baseline>`, then only seat `i mod N`
// on `<bid>+<candidate>`. It reports that seat only; its decision times are over decisions with at
// least two legal cards. A gate line (`FR-2213`) is printed only for bid `tree-bid-v5-hybrid` with
// `plan-play-v1` against `plan-play-v3`.
//
// `--workers W` spreads the games over `W` worker threads (`eval-plays-worker.ts`); results are
// merged by game index, so only the decision times differ from a run with one worker.
import { pathToFileURL } from 'node:url';
import { isMainThread } from 'node:worker_threads';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy, PlayPolicy } from '@/src/players/player';
import { createPlanPlayV2Policy } from '@/src/players/policies/plan-play-v2';
import { STRATEGY_NAMES, getPlayPolicy, getStrategy } from '@/src/players/registry';
import { evaluate } from '@/src/score/score-engine';
import { runAiLoop } from '@/src/service/ai-loop';
import { startWorker } from './datagen/worker-host';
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
export const MODES = ['whole-table', 'head-to-head'] as const;

/** The only bid and play-policy pair that prints a head-to-head gate line (spec 22 FR-2213). */
export const HEAD_TO_HEAD_GATE = {
  bid: 'tree-bid-v5-hybrid',
  baseline: 'plan-play-v1',
  candidate: 'plan-play-v3',
} as const;
/** Games per player count the head-to-head gate needs. */
export const HEAD_TO_HEAD_GATE_GAMES = 1000;

const HEAD_TO_HEAD_PRESET: EvalPreset = 'argentina-fidepo';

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
  mode: { type: 'string', choices: MODES, default: 'whole-table' },
  workers: { type: 'integer', min: 1, max: Number.MAX_SAFE_INTEGER, default: 1 },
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
function timedComposite(
  name: string,
  sink: number[],
  override?: PlayPolicy,
  minTimedMoves = 1,
): AIStrategy {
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
      const ms = performance.now() - start;
      if (moves.length >= minTimedMoves) sink.push(ms);
      return chosen;
    },
  };
}

/** Plays one seeded all-AI game, seat `s` choosing with `strategyFor(s)`. */
function playGame(
  preset: EvalPreset,
  players: number,
  seed: string,
  strategyFor: (seat: number) => AIStrategy,
) {
  const rules = getPreset(preset);
  const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
  }));
  const start = createGame({ gameId: 'eval', rules, seats, seed });
  const bots = seats.map((s) => createAiPlayer(s.seat, s.name, strategyFor(s.seat)));
  const { state } = runAiLoop(start.state, bots);
  if (state.phase !== 'game-over') {
    throw new Error(`game ${seed} stopped in phase "${state.phase}" before game over`);
  }
  return { state, board: evaluate(state) };
}

/** The whole-table figures of one game. */
interface GameRow {
  madeRate: number;
  pointsPerSeat: number;
  trump: number | null;
  noTrump: number | null;
}

function playWholeTableGame(
  preset: EvalPreset,
  strategy: AIStrategy,
  players: number,
  seed: string,
): GameRow {
  const { state, board } = playGame(preset, players, seed, () => strategy);
  let made = 0;
  let points = 0;
  for (let seat = 0; seat < players; seat += 1) {
    made += board.madeCount[seat];
    points += board.totals[seat];
  }
  const byRegime: Record<'trump' | 'noTrump', number[]> = { trump: [], noTrump: [] };
  board.hands.forEach((hand, k) => {
    const handPoints = mean(hand.perSeat.map((p) => p.points));
    byRegime[state.completedHands[k].trumpSuit === null ? 'noTrump' : 'trump'].push(handPoints);
  });
  return {
    madeRate: made / (board.hands.length * players),
    pointsPerSeat: points / players,
    trump: byRegime.trump.length === 0 ? null : mean(byRegime.trump),
    noTrump: byRegime.noTrump.length === 0 ? null : mean(byRegime.noTrump),
  };
}

function compositeResult(rows: readonly GameRow[], decisionMs: number[]): CompositeResult {
  return {
    madeRate: rows.map((r) => r.madeRate),
    pointsPerSeat: rows.map((r) => r.pointsPerSeat),
    decisionMs,
    regimePoints: { trump: rows.map((r) => r.trump), noTrump: rows.map((r) => r.noTrump) },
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
  const decisionMs: number[] = [];
  const strategy = timedComposite(name, decisionMs, override);
  const rows: GameRow[] = [];
  for (let i = 0; i < games; i += 1) {
    rows.push(playWholeTableGame(preset, strategy, players, `${seedPrefix}-${i}`));
  }
  return compositeResult(rows, decisionMs);
}

/** The reported seat's figures in one arm of one head-to-head game. */
interface SeatRow {
  madeRate: number;
  points: number;
  decisionMs: number[];
}

/** One unit of work for a worker: one game, in one composite (whole table) or both arms. */
export type GameTask = { players: number; index: number; seedPrefix: string } & (
  | {
      mode: 'whole-table';
      preset: EvalPreset;
      name: string;
      /** Set for the candidate, so the worker can rebuild its `plan-play-v2` override. */
      override?: { candidate: string; ablate?: Ablation };
    }
  | {
      mode: 'head-to-head';
      names: { baseline: string; candidate: string };
      candidate: string;
    }
);

export type GameTaskResult =
  | { mode: 'whole-table'; row: GameRow; decisionMs: number[]; ess: number[] }
  | { mode: 'head-to-head'; baseline: SeatRow; candidate: SeatRow; ess: number[] };

/** Game `index` of a head-to-head run: both arms, reporting seat `index mod players`. */
function playHeadToHeadGame(
  task: GameTask & { mode: 'head-to-head' },
): GameTaskResult & { mode: 'head-to-head' } {
  const { players, index, names } = task;
  const seed = `${task.seedPrefix}-${index}`;
  const reported = index % players;
  const ess: number[] = [];
  const override = candidatePolicy({
    baseline: names.baseline,
    candidate: task.candidate,
    ess,
  });
  const arm = (name: string, policy?: PlayPolicy): SeatRow => {
    const others = timedComposite(names.baseline, []);
    const decisionMs: number[] = [];
    const seat = timedComposite(name, decisionMs, policy, 2);
    const { board } = playGame(HEAD_TO_HEAD_PRESET, players, seed, (s) =>
      s === reported ? seat : others,
    );
    return {
      madeRate: board.madeCount[reported] / board.hands.length,
      points: board.totals[reported],
      decisionMs,
    };
  };
  return {
    mode: 'head-to-head',
    baseline: arm(names.baseline),
    candidate: arm(names.candidate, override),
    ess,
  };
}

/** Plays one task. Runs in a worker thread, or in this thread for a head-to-head single worker. */
export function runGameTask(task: GameTask): GameTaskResult {
  if (task.mode === 'head-to-head') return playHeadToHeadGame(task);
  const decisionMs: number[] = [];
  const ess: number[] = [];
  const override =
    task.override === undefined
      ? undefined
      : candidatePolicy({ baseline: task.name, ...task.override, ess });
  const strategy = timedComposite(task.name, decisionMs, override);
  const row = playWholeTableGame(
    task.preset,
    strategy,
    task.players,
    `${task.seedPrefix}-${task.index}`,
  );
  return { mode: 'whole-table', row, decisionMs, ess };
}

/** worker -> main. */
export type WorkerReply =
  { kind: 'result'; id: number; result: GameTaskResult } | { kind: 'error'; message: string };

const WORKER_ENTRY = new URL('./eval-plays-worker.ts', import.meta.url);

/**
 * Plays `tasks` on at most `workers` threads and returns the results in task order. Any worker
 * error, or a worker exiting before all results are in, rejects; every worker is stopped either way.
 */
async function runInWorkers(
  tasks: readonly GameTask[],
  workers: number,
  entry: string | URL,
): Promise<GameTaskResult[]> {
  const results = new Array<GameTaskResult>(tasks.length);
  const pool: ReturnType<typeof startWorker>[] = [];
  let next = 0;
  let done = 0;
  let settled = false;
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = (message: string): void => {
        settled = true;
        reject(new Error(message));
      };
      for (let w = 0; w < Math.min(workers, tasks.length); w += 1) {
        const worker = startWorker(entry);
        pool.push(worker);
        const dispatch = (): void => {
          if (next >= tasks.length) return;
          worker.postMessage({ id: next, task: tasks[next] });
          next += 1;
        };
        worker.on('message', (reply: WorkerReply) => {
          if (settled) return;
          if (reply.kind === 'error') return fail(reply.message);
          results[reply.id] = reply.result;
          done += 1;
          if (done === tasks.length) {
            settled = true;
            resolve();
          } else {
            dispatch();
          }
        });
        worker.on('error', (error) => {
          if (!settled) fail(error instanceof Error ? error.message : String(error));
        });
        worker.on('exit', (code) => {
          if (!settled) fail(`worker exited unexpectedly (code ${code})`);
        });
        dispatch();
      }
    });
  } finally {
    settled = true;
    await Promise.all(pool.map((w) => w.terminate()));
  }
  return results;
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
  return buildCell(preset, players, games, names, baseline, candidate, pair);
}

/** `playCell` with the games of both composites spread over workers. */
async function playCellInWorkers(
  preset: EvalPreset,
  players: number,
  games: number,
  seedPrefix: string,
  bid: string,
  pair: PairOptions,
  workers: number,
  entry: string | URL,
): Promise<Cell> {
  const names = compositesFor(preset, bid, pair.baseline, pair.candidate);
  const override = {
    candidate: pair.candidate,
    ...(pair.ablate === undefined ? {} : { ablate: pair.ablate }),
  };
  const tasks: GameTask[] = [false, true].flatMap((isCandidate) =>
    Array.from({ length: games }, (_, index): GameTask => ({
      mode: 'whole-table',
      preset,
      name: isCandidate ? names.candidate : names.baseline,
      ...(isCandidate ? { override } : {}),
      players,
      index,
      seedPrefix,
    })),
  );
  const results = (await runInWorkers(tasks, workers, entry)) as (GameTaskResult & {
    mode: 'whole-table';
  })[];
  const merge = (slice: typeof results): CompositeResult =>
    compositeResult(
      slice.map((r) => r.row),
      slice.flatMap((r) => r.decisionMs),
    );
  pair.ess?.push(...results.flatMap((r) => r.ess));
  return buildCell(
    preset,
    players,
    games,
    names,
    merge(results.slice(0, games)),
    merge(results.slice(games)),
    pair,
  );
}

function buildCell(
  preset: EvalPreset,
  players: number,
  games: number,
  names: Cell['names'],
  baseline: CompositeResult,
  candidate: CompositeResult,
  pair: PairOptions,
): Cell {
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

interface TableRow {
  name: string;
  madeRate: readonly number[];
  points: readonly number[];
  decisionMs: readonly number[];
  diffs: [string, string];
}

/** The column header and one line per composite; the decision-time column is last. */
function formatTable(pointsLabel: string, rows: readonly TableRow[]): string[] {
  // 26 columns, or one more than the longest name (`tree-bid-v3+single-play-v1` is 26 characters).
  const width = Math.max(26, ...rows.map((r) => r.name.length + 1));
  const head = [
    'composite'.padEnd(width),
    'made-bid'.padEnd(11),
    pointsLabel.padEnd(16),
    'made-bid diff (95% CI)'.padEnd(26),
    'points diff (95% CI)'.padEnd(26),
    'decision ms p50/p95',
  ].join('');
  return [
    head,
    ...rows.map((r) =>
      [
        r.name.padEnd(width),
        `${oneDecimal(mean(r.madeRate) * 100)} %`.padEnd(11),
        oneDecimal(mean(r.points)).padEnd(16),
        r.diffs[0].padEnd(26),
        r.diffs[1].padEnd(26),
        timing(r.decisionMs),
      ].join(''),
    ),
  ];
}

const diffColumns = (made: Interval, points: Interval): [string, string] => [
  interval(made, 100).replace(' [', ' pp ['),
  interval(points),
];

/** The §7.4 block of one cell. The decision-time column is last so it can be masked in diffs. */
export function formatCell(cell: Cell): string {
  const names = cell.names;
  const row = (name: string, r: CompositeResult, diffs: [string, string]): TableRow => ({
    name,
    madeRate: r.madeRate,
    points: r.pointsPerSeat,
    decisionMs: r.decisionMs,
    diffs,
  });
  const regimeLine = (label: string, i: Interval): string =>
    `${label}: points/seat/hand diff (95% CI) ${interval2(i)}`;
  return [
    `preset: ${cell.preset}  players: ${cell.players}  games: ${cell.games}  baseline: ${names.baseline}` +
      (cell.ablate === undefined ? '' : `  ablate: ${cell.ablate}`),
    ...formatTable('pts/seat/game', [
      row(names.baseline, cell.baseline, ['—', '—']),
      row(names.candidate, cell.candidate, diffColumns(cell.madeDiff, cell.pointsDiff)),
    ]),
    ...(cell.regimeDiff === undefined
      ? []
      : [
          regimeLine('trump hands', cell.regimeDiff.trump),
          regimeLine('no-trump hands', cell.regimeDiff.noTrump),
        ]),
  ].join('\n');
}

/** The reported seat's results over the games of one arm. */
export interface SeatResult {
  madeRate: number[];
  points: number[];
  decisionMs: number[];
}

/** Result of one head-to-head player count. */
export interface HeadToHeadCell {
  players: number;
  games: number;
  names: { baseline: string; candidate: string };
  baseline: SeatResult;
  candidate: SeatResult;
  madeDiff: Interval;
  pointsDiff: Interval;
}

async function playHeadToHeadCell(
  players: number,
  games: number,
  seedPrefix: string,
  bid: string,
  pair: PairOptions,
  workers: number,
  entry: string | URL,
): Promise<HeadToHeadCell> {
  const names = compositesFor(HEAD_TO_HEAD_PRESET, bid, pair.baseline, pair.candidate);
  const tasks: GameTask[] = Array.from({ length: games }, (_, index) => ({
    mode: 'head-to-head',
    names,
    candidate: pair.candidate,
    players,
    index,
    seedPrefix,
  }));
  const results = (
    workers === 1 ? tasks.map(runGameTask) : await runInWorkers(tasks, workers, entry)
  ) as (GameTaskResult & { mode: 'head-to-head' })[];
  pair.ess?.push(...results.flatMap((r) => r.ess));
  const merge = (rows: readonly SeatRow[]): SeatResult => ({
    madeRate: rows.map((r) => r.madeRate),
    points: rows.map((r) => r.points),
    decisionMs: rows.flatMap((r) => r.decisionMs),
  });
  const baseline = merge(results.map((r) => r.baseline));
  const candidate = merge(results.map((r) => r.candidate));
  return {
    players,
    games,
    names,
    baseline,
    candidate,
    madeDiff: pairedDifference(candidate.madeRate, baseline.madeRate),
    pointsDiff: pairedDifference(candidate.points, baseline.points),
  };
}

/** The head-to-head block of one player count (spec 22 FR-2211). */
export function formatHeadToHeadCell(cell: HeadToHeadCell): string {
  const { names } = cell;
  return [
    `preset: ${HEAD_TO_HEAD_PRESET}  players: ${cell.players}  games: ${cell.games}  mode: head-to-head  baseline: ${names.baseline}`,
    ...formatTable('pts/game', [
      { name: names.baseline, ...cell.baseline, diffs: ['—', '—'] },
      {
        name: names.candidate,
        ...cell.candidate,
        diffs: diffColumns(cell.madeDiff, cell.pointsDiff),
      },
    ]),
  ].join('\n');
}

/**
 * The head-to-head gate line (spec 22 FR-2213): none unless the bid and pair are
 * `HEAD_TO_HEAD_GATE`; otherwise it needs every player count with `HEAD_TO_HEAD_GATE_GAMES` games,
 * and is met when each has a points-difference lower end > 0 and a made-bid difference >= 0.
 */
export function headToHeadVerdict(
  cells: readonly Pick<HeadToHeadCell, 'players' | 'games' | 'madeDiff' | 'pointsDiff'>[],
  bid: string,
  pair: Pick<PairOptions, 'baseline' | 'candidate'>,
): string[] {
  if (
    bid !== HEAD_TO_HEAD_GATE.bid ||
    pair.baseline !== HEAD_TO_HEAD_GATE.baseline ||
    pair.candidate !== HEAD_TO_HEAD_GATE.candidate
  ) {
    return [];
  }
  const tag = ` [bid: ${bid}]`;
  const complete = PLAYER_COUNTS.every((n) =>
    cells.some((c) => c.players === n && c.games >= HEAD_TO_HEAD_GATE_GAMES),
  );
  if (!complete) return [`gate: not evaluated (partial run)${tag}`];
  const failing = cells
    .filter((c) => !(c.pointsDiff.low > 0 && c.madeDiff.mean >= 0))
    .map((c) => `${c.players}p`);
  return [
    failing.length === 0
      ? `gate: met (FR-2213)${tag}`
      : `gate: not met (FR-2213; failing: ${failing.join(', ')})${tag}`,
  ];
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

export interface CliDeps {
  /** The worker entry used when games run in workers (tests inject a failing one). */
  workerEntry?: string | URL;
}

/** Runs the CLI; returns the exit code. Arguments are fully validated before any output. */
export async function runCli(
  args: readonly string[],
  io: CliIo,
  deps: CliDeps = {},
): Promise<number> {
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
  const headToHead = options.mode === 'head-to-head';
  if (headToHead && options.preset !== HEAD_TO_HEAD_PRESET) {
    io.stderr(`eval-plays: --mode head-to-head needs --preset ${HEAD_TO_HEAD_PRESET}\n`);
    return 1;
  }
  if (headToHead && ablate !== undefined) {
    io.stderr('eval-plays: --mode head-to-head does not accept --ablate\n');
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
  const { games, workers } = options;
  const seedPrefix = options['seed-prefix'];
  const entry = deps.workerEntry ?? WORKER_ENTRY;
  try {
    let lines: string[];
    if (headToHead) {
      const cells: HeadToHeadCell[] = [];
      for (const players of counts) {
        const cell = await playHeadToHeadCell(
          players,
          games,
          seedPrefix,
          bid,
          pair,
          workers,
          entry,
        );
        cells.push(cell);
        io.stdout(formatHeadToHeadCell(cell) + '\n\n');
      }
      lines = headToHeadVerdict(cells, bid, pair);
    } else {
      const cells: Cell[] = [];
      for (const preset of presets) {
        for (const players of counts) {
          const cell =
            workers === 1
              ? playCell(preset, players, games, seedPrefix, bid, pair)
              : await playCellInWorkers(
                  preset,
                  players,
                  games,
                  seedPrefix,
                  bid,
                  pair,
                  workers,
                  entry,
                );
          cells.push(cell);
          io.stdout(formatCell(cell) + '\n\n');
        }
      }
      lines = verdict(cells, bid, pair);
    }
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

if (
  isMainThread &&
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  void runCli(process.argv.slice(2), {
    stdout: (t) => void process.stdout.write(t),
    stderr: (t) => void process.stderr.write(t),
  }).then((code) => {
    process.exitCode = code;
  });
}
