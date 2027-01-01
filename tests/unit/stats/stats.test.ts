// Statistics: per-game record, aggregation, game-over hook, backfill and the API handler.
import { describe, expect, it } from 'vitest';
import { runStatsBackfill } from '@/app/api/_lib/stats-backfill';
import { statsHandler } from '@/app/api/_lib/handlers';
import { GameService } from '@/src/service/game-service';
import { GameStateManager } from '@/src/state/game-state-manager';
import { StatsManager } from '@/src/state/stats-manager';
import { MemoryObjectStore } from '@/src/storage/memory-store';
import { aggregate } from '@/src/stats/aggregate';
import { computeGameStats, type GameStats } from '@/src/stats/game-stats';
import type { ScoreBoard } from '@/src/domain/types';
import { makeApi } from '../../api/support/api-fixtures';
import { FAST_AI_STRATEGY as aiStrategy } from '../service/support/service-fixtures';

function board(): ScoreBoard {
  // Seat 0: bids 1,0,2 and wins 1,2,0  -> made, missed(over by 2), missed(under by 2)
  // Seat 1: bids 0,0,1 and wins 0,0,1  -> made x3
  return {
    hands: [
      {
        handIndex: 0,
        perSeat: [
          { seat: 0, bid: 1, tricks: 1, made: true, points: 11 },
          { seat: 1, bid: 0, tricks: 0, made: true, points: 10 },
        ],
      },
      {
        handIndex: 1,
        perSeat: [
          { seat: 0, bid: 0, tricks: 2, made: false, points: -2 },
          { seat: 1, bid: 0, tricks: 0, made: true, points: 10 },
        ],
      },
      {
        handIndex: 2,
        perSeat: [
          { seat: 0, bid: 2, tricks: 0, made: false, points: -2 },
          { seat: 1, bid: 1, tricks: 1, made: true, points: 11 },
        ],
      },
    ],
    totals: [7, 31],
    madeCount: [1, 3],
    missedCount: [2, 0],
    ranking: [
      { seat: 1, total: 31, place: 1 },
      { seat: 0, total: 7, place: 2 },
    ],
  };
}

const seats = [
  { seat: 0, playerId: 'human-0', name: ' Fede  ', kind: 'human' as const },
  { seat: 1, playerId: 'ai-1', name: 'Bot', kind: 'ai' as const, strategy: 'tree-bid-v3' },
];

function game(gameId: string, playedAt = '2026-01-01T00:00:00.000Z'): GameStats {
  return computeGameStats({
    gameId,
    presetId: 'argentina-fidepo',
    playedAt,
    seats,
    scoreboard: board(),
  });
}

describe('computeGameStats', () => {
  it('counts hands, tricks, misses, streaks and bid buckets per seat', () => {
    const [human, ai] = game('a'.repeat(26)).seats;
    expect(human).toMatchObject({
      place: 2,
      hands: 3,
      handsMade: 1,
      handsMissed: 2,
      tricksWon: 3,
      tricksBid: 3,
      tricksMissed: 4,
      overMisses: 1,
      underMisses: 1,
      zeroBids: 1,
      zeroBidsMade: 0,
      maxBid: 2,
      bestHandPoints: 11,
      worstHandPoints: -2,
      longestMadeStreak: 1,
      longestMissStreak: 2,
      strategy: null,
    });
    expect(human?.byBid).toEqual([
      { bid: 0, hands: 1, made: 0 },
      { bid: 1, hands: 1, made: 1 },
      { bid: 2, hands: 1, made: 0 },
    ]);
    expect(ai).toMatchObject({
      place: 1,
      handsMade: 3,
      longestMadeStreak: 3,
      strategy: 'tree-bid-v3',
    });
  });

  it('is deterministic', () => {
    expect(JSON.stringify(game('a'.repeat(26)))).toBe(JSON.stringify(game('a'.repeat(26))));
  });
});

describe('aggregate', () => {
  const a = game('a'.repeat(26), '2026-01-01T00:00:00.000Z');
  const b = game('b'.repeat(26), '2026-01-02T00:00:00.000Z');

  it('pools every human into one group and every AI into another', () => {
    const c = computeGameStats({
      gameId: 'c'.repeat(26),
      presetId: 'argentina-fidepo',
      playedAt: '2026-01-03T00:00:00.000Z',
      seats: [
        { seat: 0, playerId: 'human-0', name: 'Someone Else', kind: 'human' as const },
        { seat: 1, playerId: 'ai-1', name: 'Bot', kind: 'ai' as const, strategy: 'other-strategy' },
      ],
      scoreboard: board(),
    });
    const report = aggregate([a, b, c]);
    expect(report.totals).toEqual({ games: 3, hands: 9 });
    expect(report.human).toMatchObject({
      seats: 3,
      wins: 0,
      winRate: 0,
      avgScore: 7,
      scoreMean: 7,
      scoreSd: 0,
      madeRate: 1 / 3,
      avgMiss: 2,
      // The most recent game's human score, to mark on the curve.
      latestScores: [7],
    });
    expect(report.ai).toMatchObject({
      seats: 3,
      wins: 3,
      winRate: 1,
      bestScore: 31,
      latestScores: [31],
    });
  });

  it('fits a normal curve to the final scores', () => {
    const lower = computeGameStats({
      gameId: 'd'.repeat(26),
      presetId: 'argentina-fidepo',
      playedAt: '2026-01-04T00:00:00.000Z',
      seats,
      scoreboard: {
        ...board(),
        ranking: [
          { seat: 1, total: 31, place: 1 },
          { seat: 0, total: 1, place: 2 },
        ],
      },
    });
    const { human } = aggregate([a, lower]);
    expect(human.scoreMean).toBe(4);
    expect(human.scoreSd).toBe(3);
  });

  it('only covers games with one player count, by default that of the latest game', () => {
    const duel = game('a'.repeat(26), '2026-01-01T00:00:00.000Z');
    const trio: GameStats = {
      ...b,
      seats: [...b.seats, { ...b.seats[1]!, seat: 2, place: 3, total: 99 }],
    };
    const latest = aggregate([duel, trio]);
    expect(latest).toMatchObject({ players: 3, totals: { games: 1 }, ai: { seats: 2 } });
    const two = aggregate([duel, trio], 2);
    expect(two).toMatchObject({ players: 2, totals: { games: 1 }, ai: { bestScore: 31 } });
    expect(aggregate([duel, trio], 5).totals.games).toBe(0);
  });

  it('fits one curve to every seat and one per AI strategy', () => {
    const { scores, models } = aggregate([a, b]);
    expect(scores).toEqual({ scoreMean: 19, scoreSd: 12 });
    expect(models).toEqual([{ strategy: 'tree-bid-v3', seats: 2, scoreMean: 31, scoreSd: 0 }]);
  });

  it('does not depend on the order of the records', () => {
    expect(aggregate([b, a])).toEqual(aggregate([a, b]));
  });

  it('reports null (not NaN) when there is nothing to divide by', () => {
    const report = aggregate([]);
    expect(report.totals).toEqual({ games: 0, hands: 0 });
    expect(report.human).toMatchObject({
      seats: 0,
      winRate: null,
      scoreMean: null,
      latestScores: [],
    });
    expect(JSON.stringify(report)).not.toContain('NaN');
  });
});

async function playToEnd(service: GameService): Promise<string> {
  const created = await service.createGame({ humanName: 'Tester', aiCount: 2 });
  let update = created.update;
  let n = 0;
  while (update.view.phase !== 'game-over') {
    update = await service.submitMove(created.gameId, created.seatToken, {
      version: update.version,
      moveId: update.legalMoves[0]!.id,
      clientRequestId: `m-${n++}`,
    });
  }
  return created.gameId;
}

describe('recording and backfill', () => {
  it('records stats when a game ends, once, and matches the final scoreboard', async () => {
    const store = new MemoryObjectStore();
    const state = new GameStateManager(store);
    const stats = new StatsManager(store);
    const service = new GameService({ state, stats, aiStrategy });
    const id = await playToEnd(service);

    expect(await stats.has(id)).toBe(true);
    const [record] = await stats.readAll();
    const tip = await state.loadLatest(id);
    expect(record?.seats.map((s) => s.total)).toEqual(tip.scoreboard.totals);
    // Recording again is a no-op (idempotent).
    expect(await stats.record(record!)).toBe(false);
    expect(await stats.readAll()).toHaveLength(1);
  });

  it('backfills finished games without a record, skips unfinished ones, and is idempotent', async () => {
    const store = new MemoryObjectStore();
    const state = new GameStateManager(store);
    const withoutStats = new GameService({ state, aiStrategy }); // the "past" games: no hook
    const finished = await playToEnd(withoutStats);
    await withoutStats.createGame({ humanName: 'Slow', aiCount: 2 }); // never finished

    const first = await runStatsBackfill(store);
    expect(first).toEqual({
      scanned: 2,
      recorded: 1,
      alreadyRecorded: 0,
      unfinished: 1,
      failed: 0,
    });
    const stats = new StatsManager(store);
    expect([...(await stats.recordedIds())]).toEqual([finished]);

    const second = await runStatsBackfill(store);
    expect(second).toEqual({
      scanned: 2,
      recorded: 0,
      alreadyRecorded: 1,
      unfinished: 1,
      failed: 0,
    });
    expect(await stats.readAll()).toHaveLength(1);
  });

  it('keeps stats after the game keys are deleted (retention)', async () => {
    const store = new MemoryObjectStore();
    const state = new GameStateManager(store);
    const stats = new StatsManager(store);
    const id = await playToEnd(new GameService({ state, stats, aiStrategy }));
    const keys = (await store.list(`games/${id}/`)).keys;
    await store.delete(keys);
    expect((await stats.report()).totals.games).toBe(1);
  });
});

describe('GET /api/stats handler', () => {
  it('answers 200 with the report', async () => {
    const api = makeApi();
    const stats = new StatsManager(api.store);
    await stats.record(game('c'.repeat(26)));
    api.deps.getStats = () => stats.report();
    const res = await statsHandler(new Request('http://x/api/stats'), api.deps);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { totals: { games: number }; human: { seats: number } };
    expect(body.totals.games).toBe(1);
    expect(body.human.seats).toBe(1);
  });
});
