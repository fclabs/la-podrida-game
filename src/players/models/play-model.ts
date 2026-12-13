import { z } from 'zod';
import { PLAY_FEATURES_VERSION, PLAY_FEATURE_NAMES } from '../features/play-features';
import { treeSchemaFor, walkEnsemble } from './bid-q-model';

/*
 * The card-play value model files `play-{trump,notrump,single}-v1.json` (spec 20 FR-2020, FR-2034):
 * a gradient-boosted ensemble of regression trees that predicts the hand points a seat ends with
 * after playing a candidate card. The prediction is `base_score` plus the leaf `value` of every
 * tree; a node goes left when `Math.fround(x[feature]) <= threshold` (the trainer compares float32).
 */

/** Thrown by `parsePlayModel` for a malformed model file; the message starts with `play-model:`. */
export class PlayModelError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlayModelError';
  }
}

const PlayTreeSchema = treeSchemaFor(PLAY_FEATURE_NAMES.length);

export const PlayModelSchema = z.object({
  model_version: z.literal(1),
  kind: z.literal('gbm-play'),
  model: z.enum(['trump', 'notrump', 'single']),
  features_version: z.number().int(),
  feature_names: z.array(z.string()),
  base_score: z.number(),
  trees: z.array(PlayTreeSchema).min(1),
});

export type PlayModel = z.infer<typeof PlayModelSchema>;

/** Validates a parsed model JSON; throws `PlayModelError` naming the problem. */
export function parsePlayModel(json: unknown): PlayModel {
  const result = PlayModelSchema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`);
    throw new PlayModelError(`play-model: invalid model file (${problems.join('; ')})`);
  }
  const model = result.data;
  if (model.features_version !== PLAY_FEATURES_VERSION) {
    throw new PlayModelError(
      `play-model: features_version ${model.features_version} is not ${PLAY_FEATURES_VERSION}`,
    );
  }
  const names = model.feature_names;
  if (
    names.length !== PLAY_FEATURE_NAMES.length ||
    names.some((n, i) => n !== PLAY_FEATURE_NAMES[i])
  ) {
    throw new PlayModelError('play-model: feature names differ from the code feature names');
  }
  return model;
}

/** The model's prediction for the 29-number vector `features` of one candidate card. */
export function predictPlay(model: PlayModel, features: readonly number[]): number {
  return walkEnsemble(model.base_score, model.trees, features, true);
}
