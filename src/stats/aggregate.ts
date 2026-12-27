import type { GameStats, SeatGameStats } from './game-stats';

/*
 * Aggregation of per-game records into the global report. Pure: the same records (in any order)
 * give the same report. There are no accounts, so every human seat is pooled into one `human`
 * group and every AI seat into one `ai` group; nobody is told apart by name or strategy. Scores
 * depend on the table size, so a report only covers games with one number of players.
 */

/** The numbers shown for one group of seats (all humans, or all AIs). */
export interface GroupStats {
  /** Seats played: one per player per game. */
  seats: number;
  wins: number;
  winRate: number | null;
  avgScore: number | null;
  bestScore: number | null;
  madeRate: number | null;
  /** Average number of tricks a missed hand was off by. */
  avgMiss: number | null;
  /** Normal fit of the final scores: mean and (population) standard deviation. */
  scoreMean: number | null;
  scoreSd: number | null;
  /** Final scores of this group in the most recent game, to place on the curve. */
  latestScores: number[];
}

/** Mean and (population) standard deviation of a set of final scores. */
export interface ScoreFit {
  scoreMean: number | null;
  scoreSd: number | null;
}

/** The final scores of the AI seats that played one strategy. */
export interface ModelStats extends ScoreFit {
  strategy: string;
  seats: number;
}

export interface StatsReport {
  /** Number of players of the games covered; `null` when there are no records at all. */
  players: number | null;
  totals: { games: number; hands: number };
  /** Normal fit of the final scores of every seat, human and AI: the curve. */
  scores: ScoreFit;
  human: GroupStats;
  ai: GroupStats;
  /** One entry per AI strategy seen in the covered games, by name. */
  models: ModelStats[];
}

function ratio(n: number, d: number): number | null {
  return d === 0 ? null : n / d;
}

function fit(scores: readonly number[]): ScoreFit {
  if (scores.length === 0) return { scoreMean: null, scoreSd: null };
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  const variance = scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length;
  return { scoreMean: mean, scoreSd: Math.sqrt(variance) };
}

function models(games: readonly GameStats[]): ModelStats[] {
  const byStrategy = new Map<string, number[]>();
  for (const seat of games.flatMap((g) => g.seats)) {
    if (seat.strategy === null) continue;
    const scores = byStrategy.get(seat.strategy) ?? [];
    scores.push(seat.total);
    byStrategy.set(seat.strategy, scores);
  }
  return [...byStrategy.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([strategy, scores]) => ({ strategy, seats: scores.length, ...fit(scores) }));
}

function group(games: readonly GameStats[], kind: SeatGameStats['kind']): GroupStats {
  const scores: number[] = [];
  let wins = 0;
  let hands = 0;
  let made = 0;
  let missed = 0;
  let tricksMissed = 0;
  for (const game of games) {
    for (const seat of game.seats) {
      if (seat.kind !== kind) continue;
      scores.push(seat.total);
      if (seat.place === 1) wins++;
      hands += seat.hands;
      made += seat.handsMade;
      missed += seat.handsMissed;
      tricksMissed += seat.tricksMissed;
    }
  }
  const { scoreMean: mean, scoreSd: sd } = fit(scores);
  const latest = games.at(-1);
  return {
    seats: scores.length,
    wins,
    winRate: ratio(wins, scores.length),
    avgScore: mean,
    bestScore: scores.length === 0 ? null : Math.max(...scores),
    madeRate: ratio(made, hands),
    avgMiss: ratio(tricksMissed, missed),
    scoreMean: mean,
    scoreSd: sd,
    latestScores:
      latest === undefined ? [] : latest.seats.filter((s) => s.kind === kind).map((s) => s.total),
  };
}

/**
 * Builds the report from the games with `players` players, by default the player count of the most
 * recent game. Order of `records` does not matter.
 */
export function aggregate(records: readonly GameStats[], players?: number): StatsReport {
  // Oldest first, so "the latest game" is the same for any input order.
  const sorted = [...records].sort(
    (a, b) => a.playedAt.localeCompare(b.playedAt) || a.gameId.localeCompare(b.gameId),
  );
  const count = players ?? sorted.at(-1)?.seats.length ?? null;
  const games = sorted.filter((g) => g.seats.length === count);
  return {
    players: count,
    totals: { games: games.length, hands: games.reduce((n, g) => n + g.handCount, 0) },
    scores: fit(games.flatMap((g) => g.seats.map((s) => s.total))),
    human: group(games, 'human'),
    ai: group(games, 'ai'),
    models: models(games),
  };
}
