// `tree-bid-v2-explore`: the v2 bid-value model with 40 % exploration of the bid (data generation).
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { checkInvariants } from '@/src/engine/invariants';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy } from '@/src/players/player';
import { createPlayers, getStrategy } from '@/src/players/registry';
import { EXPLORE_PERCENT } from '@/src/players/strategies/explore-bid';
import { runAiLoop } from '@/src/service/ai-loop';

const base = getStrategy('tree-bid-v2');
const explore = getStrategy('tree-bid-v2-explore');

const seatsOf = (n: number, strategy: string): SeatInfo[] =>
  Array.from({ length: n }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
    strategy,
  }));

const neverRng: Rng = {
  int: () => {
    throw new Error('rng must not be used');
  },
  shuffle: () => {
    throw new Error('rng must not be used');
  },
};

interface Sample {
  baseBid: number;
  exploreBid: number;
  cards: number;
  legal: number[];
}

/** Plays games where `explore` decides; at each bid also asks `tree-bid-v2` what it would bid. */
function sampleBids(n: number, games: number, tag: string): Sample[] {
  const samples: Sample[] = [];
  const probe: AIStrategy = {
    name: 'tree-bid-v2-explore',
    choose(view, moves, rng, knowledge) {
      const chosen = explore.choose(view, moves, rng, knowledge);
      if (moves.length > 0 && moves[0].move.type === 'bid') {
        const b = base.choose(view, moves, neverRng, knowledge);
        const bid = (m: LegalMove) => (m.move.type === 'bid' ? m.move.tricks : -1);
        samples.push({
          baseBid: bid(b),
          exploreBid: bid(chosen),
          cards: view.yourHand.length,
          legal: moves.map(bid),
        });
      }
      return chosen;
    },
  };
  const seats = seatsOf(n, 'tree-bid-v2-explore');
  for (let i = 0; i < games; i++) {
    const start = createGame({
      gameId: 'x',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: `${tag}-${n}-${i}`,
    });
    const players = seats.map((s) => createAiPlayer(s.seat, s.name, probe));
    const result = runAiLoop(start.state, players);
    expect(checkInvariants(result.state)).toEqual([]);
    expect(result.state.phase).toBe('game-over');
  }
  return samples;
}

describe('tree-bid-v2-explore', () => {
  it('is registered under its name and tree-bid-v2 is unchanged', () => {
    expect(explore.name).toBe('tree-bid-v2-explore');
    expect(base.name).toBe('tree-bid-v2');
    expect(EXPLORE_PERCENT).toBe(40);
  });

  it('is deterministic for a seed', () => {
    const a = sampleBids(4, 5, 'det');
    const b = sampleBids(4, 5, 'det');
    expect(a.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  }, 120_000);

  it('explores about 40 % of bids, by at most 2 tricks, always legally', () => {
    const samples = sampleBids(5, 60, 'rate');
    let moved = 0;
    for (const s of samples) {
      expect(s.legal).toContain(s.exploreBid);
      if (s.exploreBid !== s.baseBid) {
        moved += 1;
        // the nearest legal bid to base +- 1..2 (a forbidden dealer bid can push one further)
        expect(Math.abs(s.exploreBid - s.baseBid)).toBeLessThanOrEqual(3);
      }
    }
    // some explored bids land on the same value (clamped at 0 or cards, or rounded back)
    const rate = moved / samples.length;
    expect(rate).toBeGreaterThan(0.2);
    expect(rate).toBeLessThan(0.42);
  }, 120_000);

  it('draws only from the seat rng: with the draw always 99 it bids exactly like tree-bid-v2', () => {
    const seats = seatsOf(3, 'tree-bid-v2');
    const start = createGame({
      gameId: 'x',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: 'nox',
    });
    const players = createPlayers(seats);
    const result = runAiLoop(start.state, players);
    expect(result.state.phase).toBe('game-over');
    const rng99: Rng = { int: () => 99, shuffle: (x) => [...x] };
    const probe: AIStrategy = {
      name: 'p',
      choose(view, moves, _rng, knowledge) {
        const chosen = explore.choose(view, moves, rng99, knowledge);
        if (moves.length > 0 && moves[0].move.type === 'bid') {
          expect(chosen.id).toBe(base.choose(view, moves, neverRng, knowledge).id);
        }
        return chosen;
      },
    };
    const start2 = createGame({
      gameId: 'x',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: 'nox2',
    });
    runAiLoop(
      start2.state,
      seats.map((s) => createAiPlayer(s.seat, s.name, probe)),
    );
  });
});
