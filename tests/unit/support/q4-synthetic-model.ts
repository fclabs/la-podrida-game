import { FEATURES_V3_VERSION, FEATURE_NAMES_V3 } from '@/src/players/features/bid-features-v3';
import type { BidQ4Model, TreeEnsemble } from '@/src/players/models/bid-q4-model';

/** Index of a v3 feature name in the 49-number model input. */
export function featureIndex(name: string): number {
  const i = FEATURE_NAMES_V3.indexOf(name);
  if (i < 0) throw new Error(`unknown feature ${name}`);
  return i;
}

/** One-tree ensemble with a single split: `feature <= threshold` gives `low`, else `high`. */
export function stump(
  feature: string,
  threshold: number,
  low: number,
  high: number,
  base = 0,
): TreeEnsemble {
  return {
    base_score: base,
    trees: [
      {
        feature: [featureIndex(feature), -2, -2],
        threshold: [threshold, 0, 0],
        left: [1, -1, -1],
        right: [2, -1, -1],
        value: [0, low, high],
      },
    ],
  };
}

/** An ensemble that predicts `value` for every input (a one-node tree). */
export function constantEnsemble(value: number): TreeEnsemble {
  return {
    base_score: 0,
    trees: [{ feature: [-2], threshold: [0], left: [-1], right: [-1], value: [value] }],
  };
}

/**
 * A tiny valid two-head model over the real feature names: tricks grows with `bid` and with the
 * trump count; made falls once the bid exceeds the estimate (`bid_minus_est`). Override any field.
 */
export function buildSyntheticQ4Model(overrides: Partial<BidQ4Model> = {}): BidQ4Model {
  const tricks = stump('n_trumps', 1.5, 0.5, 2.5);
  tricks.trees.push(stump('bid', 2.5, 0.25, 1.75).trees[0]);
  return {
    schema: 'bid-q4',
    features_version: FEATURES_V3_VERSION,
    play_policy: 'plan-play-v1',
    trained_on: ['synthetic'],
    heads: {
      tricks,
      made: stump('bid_minus_est', 0.4, 1.2, -1.8, 0.1),
    },
    feature_names: [...FEATURE_NAMES_V3],
    ...overrides,
  };
}
