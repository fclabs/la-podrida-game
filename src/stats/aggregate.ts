import type { GameStats, SeatGameStats } from './game-stats';

/*
 * Aggregation of per-game records into the global report. Pure: the same records (in any order)
 * give the same report. There are no accounts, so every human seat is pooled into one `human`
 * group and every AI seat into one `ai` group; nobody is told apart by name or strategy.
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

export interface StatsReport {
  totals: { games: number; hands: number };
  human: GroupStats;
  ai: GroupStats;
}

function ratio(n: number, d: number): number | null {
  return d === 0 ? null : n / d;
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
  const mean = scores.length === 0 ? null : scores.reduce((a, b) => a + b, 0) / scores.length;
  const sd =
    mean === null
      ? null
      : Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length);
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

/** Builds the report from every game record. Order of `records` does not matter. */
export function aggregate(records: readonly GameStats[]): StatsReport {
  // Oldest first, so "the latest game" is the same for any input order.
  const sorted = [...records].sort(
    (a, b) => a.playedAt.localeCompare(b.playedAt) || a.gameId.localeCompare(b.gameId),
  );
  return {
    totals: { games: sorted.length, hands: sorted.reduce((n, g) => n + g.handCount, 0) },
    human: group(sorted, 'human'),
    ai: group(sorted, 'ai'),
  };
}
