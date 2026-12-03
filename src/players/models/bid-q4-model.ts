import { z } from 'zod';
import {
  FEATURES_V3_VERSION,
  FEATURE_NAMES_V3,
  bidCandidateFeaturesV3,
} from '../features/bid-features-v3';
import { treeSchemaFor, walkEnsemble } from './bid-q-model';

/*
 * The two-head bid model `bid-q-v4.json` (spec 18 section 7.1). Head `tricks` predicts the tricks
 * the seat wins; head `made` stores the log-odds sum that the strategy turns into the probability
 * of making the bid. Each head is a gradient-boosted ensemble in the node layout of
 * `bid-q-model.ts`: `base_score` plus the `value` of the reached leaf of every tree; a node goes
 * left when `Math.fround(x[feature]) <= threshold`.
 */

/** The bonus of `bonus-plus-tricks` scoring, the only scoring this model assumes (BR-1805). */
export const SCORE_BONUS = 10;

/** Thrown at load for a model file with a missing or malformed field or other feature names. */
export class BidQ4ModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BidQ4ModelError';
  }
}

const TreeSchema = treeSchemaFor(FEATURE_NAMES_V3.length);

const TreeEnsembleSchema = z.object({
  base_score: z.number(),
  trees: z.array(TreeSchema).min(1),
});

export type TreeEnsemble = z.infer<typeof TreeEnsembleSchema>;

const BidQ4ModelSchema = z.object({
  schema: z.literal('bid-q4'),
  features_version: z.number().int(),
  play_policy: z.string().min(1),
  trained_on: z.array(z.string()),
  heads: z.object({ tricks: TreeEnsembleSchema, made: TreeEnsembleSchema }),
  feature_names: z.array(z.string()),
});

export type BidQ4Model = z.infer<typeof BidQ4ModelSchema>;

/** Validates a parsed model JSON; throws `BidQ4ModelError` naming the problem. */
export function parseBidQ4Model(json: unknown): BidQ4Model {
  const result = BidQ4ModelSchema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new BidQ4ModelError(`bid-q4-model: invalid model file (${problems.join('; ')})`);
  }
  const model = result.data;
  if (model.features_version !== FEATURES_V3_VERSION) {
    throw new BidQ4ModelError(
      `bid-q4-model: features_version ${model.features_version} is not ${FEATURES_V3_VERSION}`,
    );
  }
  const names = model.feature_names;
  if (
    names.length !== FEATURE_NAMES_V3.length ||
    !names.every((n, i) => n === FEATURE_NAMES_V3[i])
  ) {
    throw new BidQ4ModelError('bid-q4-model: feature names differ from the code feature names');
  }
  return model;
}

const logistic = (z: number): number => 1 / (1 + Math.exp(-z));

/**
 * `T + SCORE_BONUS x clamp(M, 0, 1)` for each candidate bid, where `x` is the 44 situation numbers
 * of `bidFeaturesV3` and `M` is the logistic of the `made` head.
 */
export function predictBidScores(
  model: BidQ4Model,
  x: readonly number[],
  bids: readonly number[],
): number[] {
  return bids.map((bid) => {
    const input = [...x, ...bidCandidateFeaturesV3(x, bid)];
    const t = walkEnsemble(model.heads.tricks.base_score, model.heads.tricks.trees, input, true);
    const m = logistic(
      walkEnsemble(model.heads.made.base_score, model.heads.made.trees, input, true),
    );
    return t + SCORE_BONUS * Math.min(1, Math.max(0, m));
  });
}
