// Spec 20 FR-2034 (load errors), VC-2013 (second half) and the committed cross-checks of the play
// features (VC-2004 TypeScript half) and the model predictions, on the synthetic Iteration 8 fixtures.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PLAY_FEATURES_VERSION,
  PLAY_FEATURE_NAMES,
  playFeatures,
  type PlayInput,
} from '@/src/players/features/play-features';
import { PlayModelError, parsePlayModel, predictPlay } from '@/src/players/models/play-model';

const root = resolve(__dirname, '../../..');
const readJson = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(root, 'tests/fixtures', name), 'utf8'));

interface FeaturesFixture {
  features_version: number;
  feature_names: string[];
  rows: number;
  decisions: { input: PlayInput; cards: { card: string; features: number[] }[] }[];
}
interface PredictionsFixture {
  features_version: number;
  feature_names: string[];
  cases: {
    input: PlayInput;
    legal_cards: string[];
    regime: 'trump' | 'no_trump';
    predictions: Record<'trump' | 'notrump' | 'single', number[]>;
    chosen: { split: string; single: string };
  }[];
}

const featuresFixture = readJson('play-synthetic-features.json') as FeaturesFixture;
const predictionsFixture = readJson('play-synthetic-predictions.json') as PredictionsFixture;
const raw = {
  trump: readJson('play-synthetic-model-trump.json') as Record<string, unknown>,
  notrump: readJson('play-synthetic-model-notrump.json') as Record<string, unknown>,
  single: readJson('play-synthetic-model-single.json') as Record<string, unknown>,
};

describe('parsePlayModel', () => {
  it('loads the three synthetic models', () => {
    for (const name of ['trump', 'notrump', 'single'] as const) {
      const model = parsePlayModel(raw[name]);
      expect(model.model).toBe(name);
      expect(model.features_version).toBe(PLAY_FEATURES_VERSION);
      expect(model.feature_names).toEqual([...PLAY_FEATURE_NAMES]);
      expect(model.trees.length).toBeGreaterThan(0);
    }
  });

  it('throws PlayModelError for a missing field (VC-2013)', () => {
    for (const key of ['feature_names', 'features_version', 'base_score', 'trees', 'kind']) {
      const broken = { ...raw.trump };
      delete broken[key];
      expect(() => parsePlayModel(broken), key).toThrow(PlayModelError);
    }
    expect(() => parsePlayModel(null)).toThrow(PlayModelError);
  });

  it('throws for a wrong features_version or wrong feature names (VC-2013)', () => {
    expect(() => parsePlayModel({ ...raw.trump, features_version: 2 })).toThrow(/features_version/);
    const names = [...PLAY_FEATURE_NAMES];
    expect(() => parsePlayModel({ ...raw.trump, feature_names: names.slice(1) })).toThrow(
      PlayModelError,
    );
    const swapped = [names[1], names[0], ...names.slice(2)];
    expect(() => parsePlayModel({ ...raw.trump, feature_names: swapped })).toThrow(/feature names/);
  });

  it('throws for a corrupted tree', () => {
    const trees = structuredClone(raw.trump.trees) as { left: number[] }[];
    trees[0].left[0] = 0; // a child must come after its parent
    expect(() => parsePlayModel({ ...raw.trump, trees })).toThrow(PlayModelError);
  });
});

describe('committed cross-checks on the synthetic fixtures', () => {
  it('recomputes every features-fixture row (2,130 rows) within 1e-9', () => {
    expect(featuresFixture.features_version).toBe(PLAY_FEATURES_VERSION);
    expect(featuresFixture.feature_names).toEqual([...PLAY_FEATURE_NAMES]);
    let rows = 0;
    for (const decision of featuresFixture.decisions) {
      for (const { card, features } of decision.cards) {
        const got = playFeatures(decision.input, card);
        expect(got).toHaveLength(features.length);
        got.forEach((v, i) => {
          if (Math.abs(v - features[i]) > 1e-9) {
            throw new Error(`feature ${PLAY_FEATURE_NAMES[i]} of ${card}: ${v} vs ${features[i]}`);
          }
        });
        rows += 1;
      }
    }
    expect(rows).toBe(featuresFixture.rows);
  });

  it('reproduces the scikit-learn predictions of all three models within 1e-9', () => {
    const models = {
      trump: parsePlayModel(raw.trump),
      notrump: parsePlayModel(raw.notrump),
      single: parsePlayModel(raw.single),
    };
    expect(predictionsFixture.cases.length).toBeGreaterThan(0);
    for (const c of predictionsFixture.cases) {
      for (const name of ['trump', 'notrump', 'single'] as const) {
        c.legal_cards.forEach((card, i) => {
          const got = predictPlay(models[name], playFeatures(c.input, card));
          if (Math.abs(got - c.predictions[name][i]) > 1e-9) {
            throw new Error(`${name} ${card}: ${got} vs ${c.predictions[name][i]}`);
          }
        });
      }
    }
  });
});
