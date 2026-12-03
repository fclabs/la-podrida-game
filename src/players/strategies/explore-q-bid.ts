import type { LegalMove } from '@/src/domain/types';
import type { AIStrategy } from '../player';
import { EXPLORE_PERCENT } from './explore-bid';

/*
 * `tree-bid-v2-explore` / `tree-bid-v3-explore`: training-data generators for the next Q model. They bid like the base,
 * but with probability `EXPLORE_PERCENT` % it moves the chosen bid by -2, -1, +1 or +2 tricks
 * (clamped to 0..cards, then the nearest legal bid, so the forbidden dealer bid is never chosen).
 * Reads only the seat rng. Not meant for games.
 */

const OFFSETS: readonly number[] = [-2, -1, 1, 2];

/**
 * Wraps the Q bid strategy `base`; plays exactly like it except for the exploration. `name` defaults
 * to `tree-bid-v2-explore`; `tree-bid-v3-explore` wraps `tree-bid-v3`. Legal bids arrive in ascending
 * order, so the first nearest bid is the lower one on a tie.
 */
export function createQExploreBidStrategy(
  base: AIStrategy,
  name = 'tree-bid-v2-explore',
): AIStrategy {
  return {
    name,
    choose(view, moves, rng, knowledge) {
      const chosen = base.choose(view, moves, rng, knowledge);
      if (!(moves.length > 0 && moves[0].move.type === 'bid')) return chosen;
      if (rng.int(0, 99) >= EXPLORE_PERCENT) return chosen;
      const cards = view.yourHand.length;
      const bestTricks = chosen.move.type === 'bid' ? chosen.move.tricks : 0;
      const target = Math.min(
        Math.max(bestTricks + OFFSETS[rng.int(0, OFFSETS.length - 1)], 0),
        cards,
      );
      let best: LegalMove | null = null;
      let best_t = 0;
      for (const m of moves) {
        if (m.move.type !== 'bid') continue;
        const t = m.move.tricks;
        if (best === null || Math.abs(t - target) < Math.abs(best_t - target)) {
          best = m;
          best_t = t;
        }
      }
      if (best === null) throw new Error(`${name}: no legal bid move`);
      return best;
    },
  };
}
