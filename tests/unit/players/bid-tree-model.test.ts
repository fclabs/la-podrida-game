// Model loader and tree walk (spec 15 FR-1553, FR-1556; VC-1550, VC-1554).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  parseBidTreeModel,
  walkTree,
  type BidTreeModel,
} from '@/src/players/models/bid-tree-model';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

/**
 * The (model, prediction fixture) pairs the walk is checked against: the smoke pair and the real
 * pair (`src/players/models/bid-tree-v1.json` with `tests/fixtures/bid-tree-predictions.json`).
 */
export const MODEL_FIXTURE_PAIRS: readonly [string, string][] = [
  ['tests/fixtures/smoke/bid-tree-smoke.json', 'tests/fixtures/smoke/bid-tree-predictions.json'],
  ['src/players/models/bid-tree-v1.json', 'tests/fixtures/bid-tree-predictions.json'],
];

describe('VC-1550 walkTree parity with scikit-learn', () => {
  for (const [modelPath, fixturePath] of MODEL_FIXTURE_PAIRS) {
    it(`${modelPath}: 200 predictions within 1e-9`, () => {
      const model = parseBidTreeModel(read(modelPath));
      const fixture = read(fixturePath) as {
        features_version: number;
        rows: { features: number[]; prediction: number }[];
      };
      expect(fixture.rows).toHaveLength(200);
      for (const row of fixture.rows) {
        expect(Math.abs(walkTree(model.tree, row.features) - row.prediction)).toBeLessThan(1e-9);
      }
    });
  }

  it('compares float32-rounded features: 0.1 <= threshold 0.1 (float64) goes right', () => {
    // Math.fround(0.1) = 0.10000000149011612 > 0.1, so the float32 cast sends it right.
    const tree = {
      feature: [0, -2, -2],
      threshold: [0.1, -2, -2],
      left: [1, -1, -1],
      right: [2, -1, -1],
      value: [0, 10, 20],
    };
    expect(walkTree(tree, [0.1])).toBe(20);
    expect(walkTree(tree, [0.0625])).toBe(10);
  });
});

describe('VC-1554 parseBidTreeModel', () => {
  const good = (): Record<string, unknown> =>
    read(MODEL_FIXTURE_PAIRS[0][0]) as Record<string, unknown>;

  it('accepts the smoke model', () => {
    const model: BidTreeModel = parseBidTreeModel(good());
    expect(model.features_version).toBe(1);
    expect(model.tree.feature.length).toBeGreaterThan(1);
  });

  it('rejects features_version 2, naming it', () => {
    expect(() => parseBidTreeModel({ ...good(), features_version: 2 })).toThrow(/features_version/);
  });

  it('rejects a model without the tree field, naming it', () => {
    const rest = { ...good() };
    delete rest.tree;
    expect(() => parseBidTreeModel(rest)).toThrow(/tree/);
  });

  it('rejects other missing fields, mismatched arrays and wrong feature names', () => {
    const noCalibration = { ...good() };
    delete noCalibration.calibration;
    expect(() => parseBidTreeModel(noCalibration)).toThrow(/calibration/);
    const model = good() as { tree: Record<string, unknown[]>; feature_names: string[] };
    expect(() =>
      parseBidTreeModel({ ...model, tree: { ...model.tree, value: model.tree.value.slice(1) } }),
    ).toThrow(/tree\.value/);
    expect(() =>
      parseBidTreeModel({ ...model, feature_names: [...model.feature_names].reverse() }),
    ).toThrow(/feature_names/);
    expect(() => parseBidTreeModel(null)).toThrow(/bid-tree-model/);
  });
});
