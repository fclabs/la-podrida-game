import type { PlayPolicy } from '../player';
import { planPlayPolicy } from './plan-play';

/*
 * `plan-play-v1-explore` (spec 20 FR-2001): a training-data generator for the split card-play
 * models. It plays like `plan-play-v1` except that, with probability `EXPLORE_PLAY_PERCENT` %,
 * it plays a uniformly random legal card. Reads only the seat rng. Never seated, never used in
 * stored games (BR-2005).
 */

/** Share of play decisions (in percent) replaced by a uniform random legal card. */
export const EXPLORE_PLAY_PERCENT = 10;

/** Builds the exploring play policy, named `plan-play-v1-explore`. */
export function createPlanPlayExplorePolicy(): PlayPolicy {
  return {
    name: 'plan-play-v1-explore',
    choose(view, moves, rng, knowledge) {
      if (moves.length === 0) throw new Error('plan-play-v1-explore: no legal move');
      if (moves.length === 1) return moves[0];
      if (rng.int(0, 99) < EXPLORE_PLAY_PERCENT) return moves[rng.int(0, moves.length - 1)];
      return planPlayPolicy.choose(view, moves, rng, knowledge);
    },
  };
}
