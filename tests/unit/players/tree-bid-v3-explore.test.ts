// `tree-bid-v3-explore`: the v3 bid-value model with 40 % exploration of the bid (data generation).
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { checkInvariants } from '@/src/engine/invariants';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';
import { createQExploreBidStrategy } from '@/src/players/strategies/explore-q-bid';
import { runAiLoop } from '@/src/service/ai-loop';

const base = getStrategy('tree-bid-v3');
const explore = getStrategy('tree-bid-v3-explore');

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

const bidOf = (m: LegalMove): number => (m.move.type === 'bid' ? m.move.tricks : -1);

interface Decision {
  view: PlayerView;
  moves: LegalMove[];
  knowledge: Parameters<AIStrategy['choose']>[3];
}

/** Collects seeded bidding decisions by playing games with `tree-bid-v3`. */
function collectDecisions(count: number): Decision[] {
  const out: Decision[] = [];
  const probe: AIStrategy = {
    name: 'probe',
    choose(view, moves, rng, knowledge) {
      if (moves.length > 0 && moves[0].move.type === 'bid' && out.length < count) {
        out.push({ view, moves, knowledge });
      }
      return base.choose(view, moves, rng, knowledge);
    },
  };
  for (let n = 3; n <= 6 && out.length < count; n++) {
    for (let i = 0; i < 30 && out.length < count; i++) {
      const seats = seatsOf(n, 'tree-bid-v3');
      const start = createGame({
        gameId: 'x',
        rules: getPreset('argentina-fidepo'),
        seats,
        seed: `v3x-${n}-${i}`,
      });
      runAiLoop(
        start.state,
        seats.map((s) => createAiPlayer(s.seat, s.name, probe)),
      );
    }
  }
  return out;
}

describe('tree-bid-v3-explore', () => {
  const decisions = collectDecisions(200);

  it('is registered and wraps tree-bid-v3', () => {
    expect(explore.name).toBe('tree-bid-v3-explore');
    expect(base.name).toBe('tree-bid-v3');
    expect(getStrategy('tree-bid-v2-explore').name).toBe('tree-bid-v2-explore');
    expect(decisions.length).toBe(200);
  });

  it('with the draw always 99 it returns exactly what tree-bid-v3 returns on 200 decisions', () => {
    const rng99: Rng = { int: () => 99, shuffle: (x) => [...x] };
    for (const d of decisions) {
      const got = explore.choose(d.view, d.moves, rng99, d.knowledge);
      expect(got.id).toBe(base.choose(d.view, d.moves, neverRng, d.knowledge).id);
    }
  });

  it('with exploration forced and offset +2 it picks the legal bid nearest min(best+2, cards)', () => {
    // int(0, 99) -> 0 (< 40: explore); int(0, 3) -> 3 (offset +2)
    const forced: Rng = { int: (_lo, hi) => (hi === 99 ? 0 : 3), shuffle: (x) => [...x] };
    let moved = 0;
    for (const d of decisions) {
      const best = bidOf(base.choose(d.view, d.moves, neverRng, d.knowledge));
      const cards = d.view.yourHand.length;
      const target = Math.min(best + 2, cards);
      const legal = d.moves.map(bidOf);
      const dist = Math.min(...legal.map((t) => Math.abs(t - target)));
      const expected = Math.min(...legal.filter((t) => Math.abs(t - target) === dist));
      const got = bidOf(explore.choose(d.view, d.moves, forced, d.knowledge));
      expect(legal).toContain(got);
      expect(got).toBe(expected);
      if (got !== best) moved += 1;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('returns the lower bid when two legal bids are equidistant from the target', () => {
    const d = decisions.find((x) => x.view.yourHand.length >= 5);
    if (d === undefined) throw new Error('no decision with 5+ cards');
    const mk = (tricks: number): LegalMove => {
      const m = d.moves.find((x) => bidOf(x) === tricks) ?? d.moves[0];
      return { ...m, move: { type: 'bid', tricks } } as LegalMove;
    };
    const moves = [mk(0), mk(2), mk(3)]; // 1 is missing: target 1 is equidistant to 0 and 2
    const rng: Rng = { int: (_lo, hi) => (hi === 99 ? 0 : 1), shuffle: (x) => [...x] }; // offset -1
    const fixed: AIStrategy = { name: 'fixed', choose: (_v, ms) => ms[1] }; // chosen bid 2
    const wrapped = createQExploreBidStrategy(fixed, 'tmp-explore');
    expect(wrapped.name).toBe('tmp-explore');
    expect(bidOf(wrapped.choose(d.view, moves, rng, d.knowledge))).toBe(0);
  });

  it('plays 20 seeded full games of tree-bid-v3-explore+plan-play-v1 without an invalid move', () => {
    const composite = getStrategy('tree-bid-v3-explore+plan-play-v1');
    for (let i = 0; i < 20; i++) {
      const n = 3 + (i % 4);
      const seats = seatsOf(n, 'tree-bid-v3-explore+plan-play-v1');
      const start = createGame({
        gameId: 'x',
        rules: getPreset('argentina-fidepo'),
        seats,
        seed: `v3e-${i}`,
      });
      const result = runAiLoop(
        start.state,
        seats.map((s) => createAiPlayer(s.seat, s.name, composite)),
      );
      expect(checkInvariants(result.state)).toEqual([]);
      expect(result.state.phase).toBe('game-over');
    }
  }, 300_000);
});
