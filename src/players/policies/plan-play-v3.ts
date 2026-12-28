import type { LegalMove, PlayerView, PlayKnowledge, Rng } from '@/src/domain/types';
import type { PlayPolicy } from '../player';
import { rolloutV2Fast, scoreCandidatesWith, type CandidateScores } from './plan-play-v2';
import { toBidPolicy } from './to-bid';

/*
 * `plan-play-v3` (spec 22 FR-2201..2207): Monte-Carlo rollouts with every seat (the deciding seat
 * included) playing `rollout-v2`, on the first K deals of the tracker, each counted once (no
 * weighting or resampling), with a much larger budget than `plan-play-v1` / `-v2`. The scoring
 * loop is `plan-play-v2`'s; only the weighting switch and the budget differ.
 */

/**
 * Rollout work per decision: `K = clamp(floor(ROLLOUT_WORK_V3 / (L x R)), 32, 2048)`. Frozen
 * (spec 22 BR-2204): the largest candidate meeting both time limits on the reference machine.
 * Changing it changes the cards chosen, so after release a new value needs a new policy name.
 */
export const ROLLOUT_WORK_V3 = 320_000;

const MIN_SAMPLES = 32;
const MAX_SAMPLES = 2048;

/** Number of deals for `legal` candidates and `remaining` cards still to be played (FR-2205). Pure. */
export function rolloutBudgetV3(legal: number, remaining: number): number {
  const k = Math.floor(ROLLOUT_WORK_V3 / (legal * remaining));
  return Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, k));
}

/** Scores each legal move by its mean rollout score over K unweighted deals (FR-2201, FR-2204). */
export function scoreCandidates(
  view: PlayerView,
  moves: readonly LegalMove[],
  rng: Rng,
  knowledge: PlayKnowledge,
): CandidateScores {
  // Checked here so the errors name this policy rather than `plan-play-v2`.
  if (view.you === null) throw new Error('plan-play-v3: view.you is null');
  if (moves.some((m) => m.move.type !== 'play')) {
    throw new Error('plan-play-v3: not a playing decision');
  }
  return scoreCandidatesWith(view, moves, rng, knowledge, rolloutV2Fast, {
    weights: false,
    budget: rolloutBudgetV3,
  });
}

/** The `plan-play-v3` play policy (FR-2201..2207). */
export const planPlayV3Policy: PlayPolicy = {
  name: 'plan-play-v3',
  choose(view, moves, rng, knowledge) {
    if (moves.length === 0) throw new Error('plan-play-v3: no legal move');
    if (moves.length === 1) return moves[0];
    if (knowledge.playedTricks === null) return toBidPolicy.choose(view, moves, rng, knowledge);
    const { scores } = scoreCandidates(view, moves, rng, knowledge);
    let best = scores[0];
    for (const s of scores) if (s.mean > best.mean) best = s;
    return best.move;
  },
};
