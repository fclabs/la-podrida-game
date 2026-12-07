// The two-head bid model `tree-bid-v4`: parser, scoring and strategy on a synthetic model.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import {
  FEATURE_NAMES_V3,
  bidCandidateFeaturesV3,
  bidFeaturesV3,
} from '@/src/players/features/bid-features-v3';
import {
  type BidQ4Model,
  BidQ4ModelError,
  SCORE_BONUS,
  parseBidQ4Model,
  predictBidScores,
} from '@/src/players/models/bid-q4-model';
import type { AIStrategy } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';
import { UnsupportedDeckError } from '@/src/players/strategies/baseline';
import { createQ4BidStrategy } from '@/src/players/strategies/q4-bid';
import { bidInputOf } from '@/src/players/strategies/q-bid';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { buildSyntheticQ4Model, constantEnsemble } from '../support/q4-synthetic-model';

const neverRng: Rng = {
  int: () => {
    throw new Error('rng must not be used');
  },
  shuffle: () => {
    throw new Error('rng must not be used');
  },
};

interface Decision {
  view: PlayerView;
  moves: LegalMove[];
}

/** Seeded bidding decisions of random-strategy games over 3..6 players. */
function collectDecisions(count: number): Decision[] {
  const out: Decision[] = [];
  const probe: AIStrategy = {
    name: 'probe',
    choose(view, moves, rng, knowledge) {
      if (moves.length > 0 && moves[0].move.type === 'bid' && out.length < count) {
        out.push({ view, moves });
      }
      return randomStrategy.choose(view, moves, rng, knowledge);
    },
  };
  for (let g = 0; out.length < count && g < 400; g++) {
    const n = 3 + (g % 4);
    const seats: SeatInfo[] = Array.from({ length: n }, (_, i) => ({
      seat: i,
      playerId: `ai-${i}`,
      name: `AI ${i}`,
      kind: 'ai' as const,
    }));
    const start = createGame({
      gameId: 'q4',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: `q4-${g}`,
    });
    runAiLoop(
      start.state,
      seats.map((s) => createAiPlayer(s.seat, s.name, probe)),
    );
  }
  return out;
}

const tricksOf = (m: LegalMove): number => (m.move.type === 'bid' ? m.move.tricks : -1);

describe('parseBidQ4Model', () => {
  const synthetic = buildSyntheticQ4Model();

  it('accepts the synthetic model (also after a JSON round trip)', () => {
    expect(parseBidQ4Model(JSON.parse(JSON.stringify(synthetic))).play_policy).toBe('plan-play-v1');
    expect(FEATURE_NAMES_V3.length).toBe(49);
  });

  it('VC-1806: a different features_version throws BidQ4ModelError', () => {
    expect(() => parseBidQ4Model({ ...synthetic, features_version: 2 })).toThrow(BidQ4ModelError);
  });

  it('VC-1806: a model without heads.made throws BidQ4ModelError', () => {
    const bad = JSON.parse(JSON.stringify(synthetic)) as { heads: Record<string, unknown> };
    delete bad.heads.made;
    expect(() => parseBidQ4Model(bad)).toThrow(BidQ4ModelError);
  });

  it('throws BidQ4ModelError for every missing top-level field', () => {
    for (const key of Object.keys(synthetic)) {
      const bad = { ...synthetic } as Record<string, unknown>;
      delete bad[key];
      expect(() => parseBidQ4Model(bad), key).toThrow(BidQ4ModelError);
    }
  });

  it('throws for other feature names, a wrong length, a bad schema, and a malformed tree', () => {
    const swapped = [...FEATURE_NAMES_V3];
    [swapped[0], swapped[1]] = [swapped[1], swapped[0]];
    expect(() => parseBidQ4Model({ ...synthetic, feature_names: swapped })).toThrow(
      BidQ4ModelError,
    );
    expect(() =>
      parseBidQ4Model({ ...synthetic, feature_names: FEATURE_NAMES_V3.slice(0, 48) }),
    ).toThrow(BidQ4ModelError);
    expect(() => parseBidQ4Model({ ...synthetic, schema: 'bid-q2' })).toThrow(BidQ4ModelError);
    expect(() => parseBidQ4Model({ ...synthetic, play_policy: '' })).toThrow(BidQ4ModelError);
    const tree = structuredClone(synthetic);
    tree.heads.tricks.trees[0].feature[0] = 49; // outside the 49-number input
    expect(() => parseBidQ4Model(tree)).toThrow(BidQ4ModelError);
    expect(() => parseBidQ4Model(null)).toThrow(BidQ4ModelError);
    expect(new BidQ4ModelError('x')).toBeInstanceOf(Error);
  });
});

describe('scoring', () => {
  it('VC-1821: the bonus constant is 10', () => {
    expect(SCORE_BONUS).toBe(10);
  });

  it('score = T + 10 x clamp(logistic(M), 0, 1) on a constant model', () => {
    const model: BidQ4Model = buildSyntheticQ4Model({
      heads: { tricks: constantEnsemble(2), made: constantEnsemble(0) },
    });
    const x = new Array<number>(44).fill(0);
    const [score] = predictBidScores(model, x, [1]);
    expect(score).toBeCloseTo(2 + 10 * 0.5, 12);
  });
});

describe('createQ4BidStrategy (synthetic model)', () => {
  const model = buildSyntheticQ4Model();
  const strategy = createQ4BidStrategy(model);
  const decisions = collectDecisions(200);

  /** A plain re-implementation of the spec's formula, independent of predictBidScores. */
  function reference(view: PlayerView, moves: LegalMove[]): number {
    const x = bidFeaturesV3(bidInputOf(view));
    const walk = (head: BidQ4Model['heads']['tricks'], input: number[]): number => {
      let sum = head.base_score;
      for (const t of head.trees) {
        let n = 0;
        while (t.feature[n] !== -2) {
          n = Math.fround(input[t.feature[n]]) <= t.threshold[n] ? t.left[n] : t.right[n];
        }
        sum += t.value[n];
      }
      return sum;
    };
    let best = -1;
    let bestScore = -Infinity;
    for (const m of moves) {
      const b = tricksOf(m);
      const input = [...x, ...bidCandidateFeaturesV3(x, b)];
      const p = 1 / (1 + Math.exp(-walk(model.heads.made, input)));
      const score = walk(model.heads.tricks, input) + 10 * Math.min(1, Math.max(0, p));
      if (score > bestScore) {
        best = b;
        bestScore = score;
      }
    }
    return best;
  }

  it('has the default name and carries the play policy of the model', () => {
    expect(strategy.name).toBe('tree-bid-v4');
    expect(strategy.playPolicy).toBe('plan-play-v1');
    expect(createQ4BidStrategy(model, 'other').name).toBe('other');
  });

  it('VC-1812: returns the reference bid on 200 seeded bidding views, never the forbidden bid', () => {
    expect(decisions.length).toBe(200);
    const chosenBids = new Set<number>();
    let dealerViews = 0;
    for (const d of decisions) {
      const got = strategy.choose(d.view, d.moves, neverRng);
      expect(tricksOf(got)).toBe(reference(d.view, d.moves));
      expect(d.moves.map((m) => m.id)).toContain(got.id);
      chosenBids.add(tricksOf(got));
      if (d.view.dealer === d.view.you) {
        dealerViews++;
        const others = d.view.seats.reduce((a, s) => a + (s.bid ?? 0), 0);
        expect(others + tricksOf(got)).not.toBe(d.view.yourHand.length);
      }
    }
    expect(dealerViews).toBeGreaterThan(0);
    expect(chosenBids.size).toBeGreaterThan(1);
  });

  it('VC-1812: two calls with different rng seeds agree and the rng is never read', () => {
    const rngA: Rng = { int: () => 0, shuffle: (x) => [...x] };
    const rngB: Rng = { int: () => 99, shuffle: (x) => [...x].reverse() };
    for (const d of decisions) {
      const a = strategy.choose(d.view, d.moves, rngA).id;
      const b = strategy.choose(d.view, d.moves, rngB).id;
      expect(a).toBe(b);
      strategy.choose(d.view, d.moves, neverRng); // throws if read
    }
  });

  it('VC-1812: with equal scores the lower bid wins', () => {
    const tie = createQ4BidStrategy(
      buildSyntheticQ4Model({ heads: { tricks: constantEnsemble(1), made: constantEnsemble(0) } }),
    );
    for (const d of decisions.slice(0, 50)) {
      expect(tricksOf(tie.choose(d.view, d.moves, neverRng))).toBe(
        Math.min(...d.moves.map(tricksOf)),
      );
    }
  });

  it('VC-1813: one spanish-40 card throws UnsupportedDeckError', () => {
    const d = decisions[0];
    const view: PlayerView = {
      ...d.view,
      yourHand: [{ suit: 'O', rank: 'R' }, ...d.view.yourHand.slice(1)],
    };
    expect(() => strategy.choose(view, d.moves, neverRng)).toThrow(UnsupportedDeckError);
  });

  it('VC-1813: a no-trump 17-card hand with 3 players returns a legal bid', () => {
    const d = decisions.find((x) => x.view.seats.length === 3)!;
    const suits = ['S', 'H', 'D', 'C'];
    const ranks = ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'];
    const hand = ranks.flatMap((rank) => suits.map((suit) => ({ suit, rank }))).slice(0, 17);
    const moves: LegalMove[] = Array.from({ length: 18 }, (_, tricks) => ({
      id: `bid-${tricks}`,
      move: { type: 'bid' as const, seat: d.view.you ?? 0, tricks },
    }));
    const view: PlayerView = { ...d.view, yourHand: hand, trumpCard: null };
    const got = strategy.choose(view, moves, neverRng);
    expect(moves.map((m) => m.id)).toContain(got.id);
  });

  it('plays whole games to game-over when seated with a play policy', () => {
    const seats: SeatInfo[] = Array.from({ length: 4 }, (_, i) => ({
      seat: i,
      playerId: `ai-${i}`,
      name: `AI ${i}`,
      kind: 'ai' as const,
    }));
    const start = createGame({
      gameId: 'q4g',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: 'q4-game',
    });
    const result = runAiLoop(
      start.state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
    expect(result.state.phase).toBe('game-over');
  });
});

describe('createQ4BidStrategy (real model, VC-1812)', () => {
  interface FixtureCase {
    input: Parameters<typeof bidFeaturesV3>[0];
    legal_bids: number[];
    chosen: number;
  }
  const model = parseBidQ4Model(
    JSON.parse(readFileSync('src/players/models/bid-q-v4.json', 'utf8')),
  );
  const fixture = JSON.parse(readFileSync('tests/fixtures/bid-q4-predictions.json', 'utf8')) as {
    cases: FixtureCase[];
  };

  it('stores play_policy plan-play-v1 and is registered as tree-bid-v4', () => {
    expect(model.play_policy).toBe('plan-play-v1');
    expect(getStrategy('tree-bid-v4+plan-play-v1').name).toBe('tree-bid-v4+plan-play-v1');
    expect(getStrategy('tree-bid-v4').playPolicy).toBe('plan-play-v1');
  });

  it('chooses the Python reference bid on the 200 fixture decisions', () => {
    expect(fixture.cases).toHaveLength(200);
    for (const c of fixture.cases) {
      const x = bidFeaturesV3(c.input);
      const scores = predictBidScores(model, x, c.legal_bids);
      let best = 0;
      scores.forEach((sc, i) => {
        if (sc > (scores[best] ?? -Infinity)) best = i;
      });
      expect(c.legal_bids[best]).toBe(c.chosen);
    }
  });
});

describe('BR-1807 dependencies', () => {
  it('VC-1821: package.json dependencies equal the committed list', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies).toEqual({
      '@noble/hashes': '2.4.0',
      '@vercel/blob': '2.9.0',
      next: '16.4.6',
      react: '19.3.1',
      'react-dom': '19.3.1',
      zod: '4.6.7',
    });
  });
});
