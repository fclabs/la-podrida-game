import { z } from 'zod';
import type { ScoreBoard, SeatInfo } from '@/src/domain/types';

/*
 * Per-game statistics. One record per finished game, computed only from the terminal scoreboard
 * and the seats, so it is a pure, deterministic function of the game: computing it twice gives the
 * same bytes (idempotent), and it can be rebuilt for any past game from its last commit.
 * Aggregation over many records lives in `aggregate.ts`.
 */

const nonNegativeInt = z.int().min(0);

/** How one seat did at one bid size: hands played at it and how many were made. */
const ByBidSchema = z.strictObject({
  bid: nonNegativeInt,
  hands: nonNegativeInt,
  made: nonNegativeInt,
});

/** One seat's numbers for one game. */
export const SeatGameStatsSchema = z.strictObject({
  seat: nonNegativeInt,
  name: z.string(),
  kind: z.enum(['human', 'ai']),
  /** The AI strategy name; `null` for a human seat. */
  strategy: z.string().nullable(),
  place: z.int().min(1),
  total: z.number(),
  hands: nonNegativeInt,
  handsMade: nonNegativeInt,
  handsMissed: nonNegativeInt,
  /** Tricks won over every hand. */
  tricksWon: nonNegativeInt,
  /** Tricks bid over every hand. */
  tricksBid: nonNegativeInt,
  /** Sum of |bid − tricks won| over the missed hands: how far off the misses were. */
  tricksMissed: nonNegativeInt,
  /** Missed hands where the seat won more tricks than it bid / fewer than it bid. */
  overMisses: nonNegativeInt,
  underMisses: nonNegativeInt,
  zeroBids: nonNegativeInt,
  zeroBidsMade: nonNegativeInt,
  maxBid: nonNegativeInt,
  bestHandPoints: z.number(),
  worstHandPoints: z.number(),
  longestMadeStreak: nonNegativeInt,
  longestMissStreak: nonNegativeInt,
  byBid: z.array(ByBidSchema),
});

/** `stats/games/{gameId}.json`. */
export const GameStatsSchema = z.strictObject({
  schemaVersion: z.literal(1),
  gameId: z.string(),
  presetId: z.string(),
  /** `meta.createdAt` of the game. */
  playedAt: z.string(),
  handCount: nonNegativeInt,
  seats: z.array(SeatGameStatsSchema),
});

export type SeatGameStats = z.infer<typeof SeatGameStatsSchema>;
export type GameStats = z.infer<typeof GameStatsSchema>;

export interface GameStatsInput {
  gameId: string;
  presetId: string;
  playedAt: string;
  seats: readonly SeatInfo[];
  /** The scoreboard of the terminal (`game-over`) commit. */
  scoreboard: ScoreBoard;
}

/** Computes the record of a finished game. Throws `RangeError` if a seat has no ranking entry. */
export function computeGameStats(input: GameStatsInput): GameStats {
  const { scoreboard } = input;
  const seats = input.seats.map((info): SeatGameStats => {
    const rank = scoreboard.ranking.find((r) => r.seat === info.seat);
    if (rank === undefined) {
      throw new RangeError(`computeGameStats: no ranking entry for seat ${info.seat}`);
    }
    const rows = scoreboard.hands
      .map((h) => h.perSeat.find((p) => p.seat === info.seat))
      .filter((p) => p !== undefined);

    let handsMade = 0;
    let tricksWon = 0;
    let tricksBid = 0;
    let tricksMissed = 0;
    let overMisses = 0;
    let underMisses = 0;
    let zeroBids = 0;
    let zeroBidsMade = 0;
    let maxBid = 0;
    let bestHandPoints = 0;
    let worstHandPoints = 0;
    let madeStreak = 0;
    let missStreak = 0;
    let longestMadeStreak = 0;
    let longestMissStreak = 0;
    const byBid = new Map<number, { hands: number; made: number }>();

    rows.forEach((row, i) => {
      tricksWon += row.tricks;
      tricksBid += row.bid;
      maxBid = Math.max(maxBid, row.bid);
      bestHandPoints = i === 0 ? row.points : Math.max(bestHandPoints, row.points);
      worstHandPoints = i === 0 ? row.points : Math.min(worstHandPoints, row.points);
      const slot = byBid.get(row.bid) ?? { hands: 0, made: 0 };
      slot.hands++;
      if (row.bid === 0) {
        zeroBids++;
        if (row.made) zeroBidsMade++;
      }
      if (row.made) {
        handsMade++;
        slot.made++;
        madeStreak++;
        missStreak = 0;
      } else {
        tricksMissed += Math.abs(row.bid - row.tricks);
        if (row.tricks > row.bid) overMisses++;
        else underMisses++;
        missStreak++;
        madeStreak = 0;
      }
      longestMadeStreak = Math.max(longestMadeStreak, madeStreak);
      longestMissStreak = Math.max(longestMissStreak, missStreak);
      byBid.set(row.bid, slot);
    });

    return {
      seat: info.seat,
      name: info.name,
      kind: info.kind,
      strategy: info.kind === 'ai' ? (info.strategy ?? null) : null,
      place: rank.place,
      total: rank.total,
      hands: rows.length,
      handsMade,
      handsMissed: rows.length - handsMade,
      tricksWon,
      tricksBid,
      tricksMissed,
      overMisses,
      underMisses,
      zeroBids,
      zeroBidsMade,
      maxBid,
      bestHandPoints,
      worstHandPoints,
      longestMadeStreak,
      longestMissStreak,
      byBid: [...byBid.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([bid, v]) => ({ bid, hands: v.hands, made: v.made })),
    };
  });
  return {
    schemaVersion: 1,
    gameId: input.gameId,
    presetId: input.presetId,
    playedAt: input.playedAt,
    handCount: scoreboard.hands.length,
    seats,
  };
}
