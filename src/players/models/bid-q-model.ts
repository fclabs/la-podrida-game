import { z } from 'zod';
import {
  BID_FEATURE_NAMES,
  FEATURES_V2_VERSION,
  FEATURE_NAMES_V2,
  bidCandidateFeatures,
} from '../features/bid-features-v2';

/*
 * The bid-value ("Q") model file `bid-q-v2.json`: a gradient-boosted ensemble of regression trees
 * that predicts the points a seat will score in the hand for a candidate bid. The prediction is
 * `base_score` plus the `value` of the reached leaf of every tree (the learning rate is already
 * folded into the leaf values). A node goes left when `x[feature] <= threshold` (float64).
 */

/** The tree layout shared by the Q models; `width` is the length of the input vector. */
export function treeSchemaFor(width: number) {
  return z
    .object({
      feature: z.array(z.number().int()),
      threshold: z.array(z.number()),
      left: z.array(z.number().int()),
      right: z.array(z.number().int()),
      value: z.array(z.number()),
    })
    .superRefine((tree, ctx) => {
      const n = tree.feature.length;
      if (n === 0) ctx.addIssue({ code: 'custom', message: 'tree has no nodes' });
      for (const key of ['threshold', 'left', 'right', 'value'] as const) {
        if (tree[key].length !== n) {
          ctx.addIssue({
            code: 'custom',
            message: `tree.${key} has ${tree[key].length}, want ${n}`,
          });
        }
      }
      if (ctx.issues.length > 0) return;
      for (let i = 0; i < n; i++) {
        if (tree.feature[i] === -2) continue;
        if (tree.feature[i] < 0 || tree.feature[i] >= width) {
          ctx.addIssue({ code: 'custom', message: `node ${i} has feature ${tree.feature[i]}` });
        }
        for (const child of [tree.left[i], tree.right[i]]) {
          if (child <= i || child >= n) {
            ctx.addIssue({ code: 'custom', message: `node ${i} has child ${child}` });
          }
        }
      }
    });
}

const TreeSchema = treeSchemaFor(FEATURE_NAMES_V2.length + BID_FEATURE_NAMES.length);

export type QTree = z.infer<typeof TreeSchema>;

export const BidQModelSchema = z.object({
  model_version: z.literal(2),
  kind: z.literal('gbm-q'),
  features_version: z.number().int(),
  feature_names: z.array(z.string()),
  bid_feature_names: z.array(z.string()),
  base_score: z.number(),
  trees: z.array(TreeSchema).min(1),
  trained_on: z.object({
    runs: z.array(z.string()),
    rows: z.number().int(),
    seed: z.number().int(),
    sklearn: z.string(),
    numpy: z.string(),
  }),
  metrics: z.record(z.string(), z.number()),
});

export type BidQModel = z.infer<typeof BidQModelSchema>;

/** Validates a parsed model JSON; the message starts with `bid-q-model:` and names the problem. */
export function parseBidQModel(json: unknown): BidQModel {
  const result = BidQModelSchema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new Error(`bid-q-model: invalid model file (${problems.join('; ')})`);
  }
  const model = result.data;
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length && a.every((name, i) => name === b[i]);
  if (model.features_version !== FEATURES_V2_VERSION) {
    throw new Error(
      `bid-q-model: features_version ${model.features_version} is not ${FEATURES_V2_VERSION}`,
    );
  }
  if (
    !same(model.feature_names, FEATURE_NAMES_V2) ||
    !same(model.bid_feature_names, BID_FEATURE_NAMES)
  ) {
    throw new Error('bid-q-model: feature names differ from the code feature names');
  }
  return model;
}

/** The model's prediction for the full input vector `x` (situation features then bid features). */
export function predictQ(model: BidQModel, x: readonly number[]): number {
  return walkEnsemble(model.base_score, model.trees, x, false);
}

/**
 * `base` plus the leaf value of every tree for `x`. With `float32` the feature is rounded to
 * float32 before the comparison (the Python trainers compare float32 values).
 */
export function walkEnsemble(
  base: number,
  trees: readonly QTree[],
  x: readonly number[],
  float32: boolean,
): number {
  let sum = base;
  for (const tree of trees) {
    let node = 0;
    while (tree.feature[node] !== -2) {
      const v = float32 ? Math.fround(x[tree.feature[node]]) : x[tree.feature[node]];
      node = v <= tree.threshold[node] ? tree.left[node] : tree.right[node];
    }
    sum += tree.value[node];
  }
  return sum;
}

/** Expected points for each candidate bid of a situation (`situation` = the 38 features). */
export function predictBidValues(
  model: BidQModel,
  situation: readonly number[],
  bids: readonly number[],
): number[] {
  return bids.map((bid) =>
    predictQ(model, [...situation, ...bidCandidateFeatures(situation, bid)]),
  );
}
