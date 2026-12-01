// The Q bid model `tree-bid-v2`: Python/TypeScript parity on the committed fixture, the model
// loader and games played with the strategy.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { checkInvariants } from '@/src/engine/invariants';
import type { BidInput } from '@/src/players/features/bid-features';
import { bidCandidateFeatures, bidFeaturesV2 } from '@/src/players/features/bid-features-v2';
import { parseBidQModel, predictQ } from '@/src/players/models/bid-q-model';
import { createPlayers, getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';

const MODEL = JSON.parse(readFileSync('src/players/models/bid-q-v2.json', 'utf8')) as unknown;
const FIXTURE = JSON.parse(readFileSync('tests/fixtures/bid-q-predictions.json', 'utf8')) as {
  cases: { input: BidInput; bid: number; features: number[]; prediction: number }[];
};

describe('parity with the Python implementation', () => {
  const model = parseBidQModel(MODEL);
  it('computes the same 38 features and the same prediction on every fixture case', () => {
    expect(FIXTURE.cases.length).toBe(200);
    for (const c of FIXTURE.cases) {
      const x = bidFeaturesV2(c.input);
      expect(x.length).toBe(38);
      x.forEach((v, i) => expect(Math.abs(v - c.features[i])).toBeLessThan(1e-9));
      const p = predictQ(model, [...x, ...bidCandidateFeatures(x, c.bid)]);
      expect(Math.abs(p - c.prediction)).toBeLessThan(1e-9);
    }
  });
});

describe('parseBidQModel', () => {
  it('rejects a model with other feature names', () => {
    const bad = { ...(MODEL as Record<string, unknown>), feature_names: ['x'] };
    expect(() => parseBidQModel(bad)).toThrow(/bid-q-model/);
  });
  it('rejects a tree with a child before its parent', () => {
    const m = structuredClone(MODEL) as { trees: { left: number[] }[] };
    m.trees[0].left[0] = 0;
    expect(() => parseBidQModel(m)).toThrow(/bid-q-model/);
  });
});

describe('tree-bid-v2 strategy', () => {
  it('is registered under its name', () => {
    expect(getStrategy('tree-bid-v2').name).toBe('tree-bid-v2');
  });
  for (const n of [3, 4, 5, 6]) {
    it(`${n} players: 50 games end in game-over with no illegal move`, () => {
      const seats: SeatInfo[] = Array.from({ length: n }, (_, i) => ({
        seat: i,
        playerId: `ai-${i}`,
        name: `AI ${i}`,
        kind: 'ai' as const,
        strategy: 'tree-bid-v2',
      }));
      for (let i = 0; i < 50; i++) {
        const start = createGame({
          gameId: 'q',
          rules: getPreset('argentina-fidepo'),
          seats,
          seed: `q-${n}-${i}`,
        });
        const result = runAiLoop(start.state, createPlayers(seats));
        expect(checkInvariants(result.state)).toEqual([]);
        expect(result.state.phase).toBe('game-over');
      }
    }, 120_000);
  }
});

describe('tree-bid-v3 (retrained on plan-play-v1 data)', () => {
  const model3 = parseBidQModel(
    JSON.parse(readFileSync('src/players/models/bid-q-v3.json', 'utf8')),
  );
  const fixture3 = JSON.parse(
    readFileSync('tests/fixtures/bid-q-v3-predictions.json', 'utf8'),
  ) as typeof FIXTURE;
  it('is registered under its name', () => {
    expect(getStrategy('tree-bid-v3').name).toBe('tree-bid-v3');
  });
  it('matches the Python predictions on its fixture', () => {
    expect(fixture3.cases.length).toBe(200);
    for (const c of fixture3.cases) {
      const x = bidFeaturesV2(c.input);
      const p = predictQ(model3, [...x, ...bidCandidateFeatures(x, c.bid)]);
      expect(Math.abs(p - c.prediction)).toBeLessThan(1e-9);
    }
  });
});
