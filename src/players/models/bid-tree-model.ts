import { z } from 'zod';
import { FEATURE_NAMES, FEATURES_VERSION } from '../features/bid-features';

/*
 * The bid-tree model file of spec 15 §7.6 (`bid-tree-v1.json`): a Zod schema, `parseBidTreeModel`
 * (FR-1556: a bad file throws an error naming the problem, never a silent fallback) and `walkTree`.
 */

const TreeSchema = z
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
          message: `tree.${key} has ${tree[key].length} entries, expected ${n}`,
        });
      }
    }
    if (ctx.issues.length > 0) return;
    for (let i = 0; i < n; i++) {
      if (tree.feature[i] === -2) continue; // leaf
      const f = tree.feature[i];
      if (f < 0 || f >= FEATURE_NAMES.length) {
        ctx.addIssue({
          code: 'custom',
          message: `tree node ${i} has feature index ${f} out of range`,
        });
      }
      // Children come after their parent (scikit-learn order), which also rules out cycles.
      for (const child of [tree.left[i], tree.right[i]]) {
        if (child <= i || child >= n) {
          ctx.addIssue({
            code: 'custom',
            message: `tree node ${i} has child index ${child} out of range`,
          });
        }
      }
    }
  });

/** The model file of §7.6. */
export const BidTreeModelSchema = z.object({
  model_version: z.number().int(),
  features_version: z.number().int(),
  feature_names: z.array(z.string()),
  tree: TreeSchema,
  calibration: z.record(z.string(), z.number()),
  trained_on: z.object({
    runs: z.array(z.string()),
    rows: z.number().int(),
    seed: z.number().int(),
    sklearn: z.string(),
    numpy: z.string(),
  }),
  metrics: z.object({
    test_mse: z.number(),
    test_mae: z.number(),
    test_hit_rate: z.number(),
  }),
});

export type BidTreeModel = z.infer<typeof BidTreeModelSchema>;
export type BidTree = BidTreeModel['tree'];

/**
 * Validates a parsed model JSON (FR-1556). Throws an `Error` whose message starts with
 * `bid-tree-model:` and names the problem: a missing or ill-typed field, a `features_version`
 * different from `FEATURES_VERSION`, or `feature_names` different from `FEATURE_NAMES`.
 */
export function parseBidTreeModel(json: unknown): BidTreeModel {
  const result = BidTreeModelSchema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new Error(`bid-tree-model: invalid model file (${problems.join('; ')})`);
  }
  const model = result.data;
  if (model.features_version !== FEATURES_VERSION) {
    throw new Error(
      `bid-tree-model: features_version ${model.features_version} does not match the code's FEATURES_VERSION ${FEATURES_VERSION}`,
    );
  }
  if (
    model.feature_names.length !== FEATURE_NAMES.length ||
    model.feature_names.some((name, i) => name !== FEATURE_NAMES[i])
  ) {
    throw new Error('bid-tree-model: feature_names differ from the code feature names');
  }
  return model;
}

/**
 * Walks `tree` from node 0 (§7.6): go to `left` when `Math.fround(x[feature]) <= threshold`, else
 * `right`, until a leaf (`feature === -2`); returns the leaf's `value`. `Math.fround` mirrors
 * scikit-learn's float32 cast of the features.
 */
export function walkTree(tree: BidTree, x: readonly number[]): number {
  let node = 0;
  while (tree.feature[node] !== -2) {
    node =
      Math.fround(x[tree.feature[node]]) <= tree.threshold[node]
        ? tree.left[node]
        : tree.right[node];
  }
  return tree.value[node];
}
