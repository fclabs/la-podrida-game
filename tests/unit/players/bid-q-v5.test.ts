// `tree-bid-v5`: one Q model per player count. Parity with scikit-learn on the committed fixture
// and registration.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseBidQModel, predictQ } from '@/src/players/models/bid-q-model';
import { getStrategy } from '@/src/players/registry';

const FIXTURE = JSON.parse(readFileSync('tests/fixtures/bid-q-v5-predictions.json', 'utf8')) as {
  cases: { n_players: number; x: number[]; prediction: number }[];
};

describe('tree-bid-v5 models', () => {
  const models = new Map(
    [3, 4, 5, 6].map((n) => [
      n,
      parseBidQModel(JSON.parse(readFileSync(`src/players/models/bid-q-v5-${n}p.json`, 'utf8'))),
    ]),
  );
  it('predicts what scikit-learn predicted on every fixture row', () => {
    expect(FIXTURE.cases.length).toBe(160);
    for (const c of FIXTURE.cases) {
      const p = predictQ(models.get(c.n_players)!, c.x);
      expect(Math.abs(p - c.prediction)).toBeLessThan(1e-9);
    }
  });
  it('is registered under its name', () => {
    expect(getStrategy('tree-bid-v5').name).toBe('tree-bid-v5');
  });
});
