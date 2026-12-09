import type { GameStats, SeatGameStats } from './game-stats';

/*
 * Aggregation of per-game records into the global report. Pure: the same records (in any order)
 * give the same report. Humans are told apart by their normalised name (there are no accounts);
 * AI seats are grouped by strategy so the AIs can be compared with the people.
 */

export interface BidBucket {
  bid: number;
  hands: number;
  made: number;
}

export interface PlayerStats {
  /** `human:{normalised name}` or `ai:{strategy}`. */
  key: string;
  /** The name as last typed (humans) or the strategy name (AI). */
  name: string;
  kind: 'human' | 'ai';
  games: number;
  wins: number;
  winRate: number | null;
  avgPlace: number | null;
  avgScore: number | null;
  bestScore: number | null;
  worstScore: number | null;
  hands: number;
  handsMade: number;
  handsMissed: number;
  madeRate: number | null;
  tricksWon: number;
  tricksBid: number;
  /** Sum of |bid − tricks| over the missed hands. */
  tricksMissed: number;
  /** `tricksMissed / handsMissed`: how many tricks off a miss is, on average. */
  avgMiss: number | null;
  overMisses: number;
  underMisses: number;
  avgBid: number | null;
  /** Average `tricks won − bid` per hand: positive means the player tends to take extra tricks. */
  avgTricksVsBid: number | null;
  zeroBids: number;
  zeroBidsMade: number;
  maxBid: number;
  bestHandPoints: number | null;
  longestMadeStreak: number;
  longestMissStreak: number;
  byBid: BidBucket[];
  lastPlayedAt: string;
}

export interface StatsReport {
  totals: {
    games: number;
    hands: number;
    tricks: number;
    madeRate: number | null;
    /** Games with at least one human. */
    humans: number;
  };
  /** Humans, most games first. */
  players: PlayerStats[];
  /** AI strategies, most games first. */
  ais: PlayerStats[];
}

/** Trim, collapse inner whitespace, lower-case: the identity of a human. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

function keyOf(seat: SeatGameStats): string {
  return seat.kind === 'human'
    ? `human:${normalizeName(seat.name)}`
    : `ai:${seat.strategy ?? 'unknown'}`;
}

function ratio(n: number, d: number): number | null {
  return d === 0 ? null : n / d;
}

interface Acc {
  stats: PlayerStats;
  placeSum: number;
  scoreSum: number;
  latest: string;
  bids: Map<number, BidBucket>;
}

/** Builds the report from every game record. Order of `records` does not matter. */
export function aggregate(records: readonly GameStats[]): StatsReport {
  const accs = new Map<string, Acc>();
  let hands = 0;
  let tricks = 0;
  let made = 0;
  let seatHands = 0;
  let humanGames = 0;

  // Process oldest first so "latest name" and ties resolve the same way for any input order.
  const sorted = [...records].sort(
    (a, b) => a.playedAt.localeCompare(b.playedAt) || a.gameId.localeCompare(b.gameId),
  );

  for (const game of sorted) {
    if (game.seats.some((s) => s.kind === 'human')) humanGames++;
    hands += game.handCount;
    for (const seat of game.seats) {
      tricks += seat.tricksWon;
      made += seat.handsMade;
      seatHands += seat.hands;
      const key = keyOf(seat);
      let acc = accs.get(key);
      if (acc === undefined) {
        acc = {
          stats: {
            key,
            name: seat.kind === 'human' ? seat.name.trim() : (seat.strategy ?? 'unknown'),
            kind: seat.kind,
            games: 0,
            wins: 0,
            winRate: null,
            avgPlace: null,
            avgScore: null,
            bestScore: null,
            worstScore: null,
            hands: 0,
            handsMade: 0,
            handsMissed: 0,
            madeRate: null,
            tricksWon: 0,
            tricksBid: 0,
            tricksMissed: 0,
            avgMiss: null,
            overMisses: 0,
            underMisses: 0,
            avgBid: null,
            avgTricksVsBid: null,
            zeroBids: 0,
            zeroBidsMade: 0,
            maxBid: 0,
            bestHandPoints: null,
            longestMadeStreak: 0,
            longestMissStreak: 0,
            byBid: [],
            lastPlayedAt: game.playedAt,
          },
          placeSum: 0,
          scoreSum: 0,
          latest: game.playedAt,
          bids: new Map(),
        };
        accs.set(key, acc);
      }
      const s = acc.stats;
      s.games++;
      if (seat.place === 1) s.wins++;
      acc.placeSum += seat.place;
      acc.scoreSum += seat.total;
      s.bestScore = s.bestScore === null ? seat.total : Math.max(s.bestScore, seat.total);
      s.worstScore = s.worstScore === null ? seat.total : Math.min(s.worstScore, seat.total);
      s.hands += seat.hands;
      s.handsMade += seat.handsMade;
      s.handsMissed += seat.handsMissed;
      s.tricksWon += seat.tricksWon;
      s.tricksBid += seat.tricksBid;
      s.tricksMissed += seat.tricksMissed;
      s.overMisses += seat.overMisses;
      s.underMisses += seat.underMisses;
      s.zeroBids += seat.zeroBids;
      s.zeroBidsMade += seat.zeroBidsMade;
      s.maxBid = Math.max(s.maxBid, seat.maxBid);
      if (seat.hands > 0) {
        s.bestHandPoints =
          s.bestHandPoints === null
            ? seat.bestHandPoints
            : Math.max(s.bestHandPoints, seat.bestHandPoints);
      }
      s.longestMadeStreak = Math.max(s.longestMadeStreak, seat.longestMadeStreak);
      s.longestMissStreak = Math.max(s.longestMissStreak, seat.longestMissStreak);
      for (const b of seat.byBid) {
        const bucket = acc.bids.get(b.bid) ?? { bid: b.bid, hands: 0, made: 0 };
        bucket.hands += b.hands;
        bucket.made += b.made;
        acc.bids.set(b.bid, bucket);
      }
      // Later games overwrite the display name and the last-played time.
      if (game.playedAt >= acc.latest) {
        acc.latest = game.playedAt;
        s.lastPlayedAt = game.playedAt;
        if (seat.kind === 'human') s.name = seat.name.trim();
      }
    }
  }

  const finish = (acc: Acc): PlayerStats => {
    const s = acc.stats;
    s.winRate = ratio(s.wins, s.games);
    s.avgPlace = ratio(acc.placeSum, s.games);
    s.avgScore = ratio(acc.scoreSum, s.games);
    s.madeRate = ratio(s.handsMade, s.hands);
    s.avgMiss = ratio(s.tricksMissed, s.handsMissed);
    s.avgBid = ratio(s.tricksBid, s.hands);
    s.avgTricksVsBid = s.hands === 0 ? null : (s.tricksWon - s.tricksBid) / s.hands;
    s.byBid = [...acc.bids.values()].sort((a, b) => a.bid - b.bid);
    return s;
  };
  const byActivity = (a: PlayerStats, b: PlayerStats): number =>
    b.games - a.games || b.wins - a.wins || a.key.localeCompare(b.key);
  const all = [...accs.values()].map(finish);

  return {
    totals: {
      games: records.length,
      hands,
      tricks,
      madeRate: ratio(made, seatHands),
      humans: humanGames,
    },
    players: all.filter((p) => p.kind === 'human').sort(byActivity),
    ais: all.filter((p) => p.kind === 'ai').sort(byActivity),
  };
}
