// Spec 18 VC-1812 (reference half): the TypeScript walker and strategy rule agree with the Python
// reference (scikit-learn predictions, written by `bid-model q4-export`) on 200 decisions.
//
// Two model + fixture pairs are checked: the real pair (`src/players/models/bid-q-v4.json` and
// `tests/fixtures/bid-q4-predictions.json`) when both exist, and always the small synthetic pair
// written by `ml/bid-model/tests/test_q4_export.py` (so the cross-language path always runs).
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BidInput } from '@/src/players/features/bid-features';
import { bidCandidateFeaturesV3, bidFeaturesV3 } from '@/src/players/features/bid-features-v3';
import { walkEnsemble } from '@/src/players/models/bid-q-model';
import { parseBidQ4Model, predictBidScores } from '@/src/players/models/bid-q4-model';

interface Case {
  input: BidInput;
  legal_bids: number[];
  tricks: number[];
  made_raw: number[];
  scores: number[];
  chosen: number;
}

interface Pair {
  label: string;
  model: string;
  fixture: string;
}

const root = resolve(__dirname, '../../..');
const pairs: Pair[] = [
  {
    label: 'synthetic model',
    model: 'tests/fixtures/bid-q4-synthetic-model.json',
    fixture: 'tests/fixtures/bid-q4-synthetic-predictions.json',
  },
  {
    label: 'real model',
    model: 'src/players/models/bid-q-v4.json',
    fixture: 'tests/fixtures/bid-q4-predictions.json',
  },
].filter((p) => existsSync(resolve(root, p.model)) && existsSync(resolve(root, p.fixture)));

const readJson = (path: string): unknown => JSON.parse(readFileSync(resolve(root, path), 'utf8'));

describe.each(pairs)('Python reference vs TypeScript ($label)', ({ model: modelPath, fixture }) => {
  const model = parseBidQ4Model(readJson(modelPath));
  const data = readJson(fixture) as { features_version: number; cases: Case[] };

  it('has 200 decisions and parses with parseBidQ4Model', () => {
    expect(data.features_version).toBe(3);
    expect(data.cases).toHaveLength(200);
  });

  it('matches both heads for every legal bid within 1e-9', () => {
    for (const c of data.cases) {
      const x = bidFeaturesV3(c.input);
      c.legal_bids.forEach((bid, i) => {
        const input = [...x, ...bidCandidateFeaturesV3(x, bid)];
        const t = walkEnsemble(
          model.heads.tricks.base_score,
          model.heads.tricks.trees,
          input,
          true,
        );
        const m = walkEnsemble(model.heads.made.base_score, model.heads.made.trees, input, true);
        expect(Math.abs(t - c.tricks[i])).toBeLessThan(1e-9);
        expect(Math.abs(m - c.made_raw[i])).toBeLessThan(1e-9);
      });
    }
  });

  it('scores each bid as the reference does and picks the reference bid (ties to the lower)', () => {
    const distinct = new Set<number>();
    for (const c of data.cases) {
      const scores = predictBidScores(model, bidFeaturesV3(c.input), c.legal_bids);
      scores.forEach((s, i) => expect(Math.abs(s - c.scores[i])).toBeLessThan(1e-9));
      let best = 0;
      for (let i = 1; i < scores.length; i++) {
        if (scores[i] > scores[best]) best = i;
      }
      expect(c.legal_bids[best]).toBe(c.chosen);
      distinct.add(c.chosen);
    }
    expect(distinct.size).toBeGreaterThan(1);
  });
});
