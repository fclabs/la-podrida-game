import type { LegalMove } from '@/src/domain/types';
import type { AIStrategy } from '../player';
import { EXPLORE_PERCENT } from './explore-bid';

/*
 * `tree-bid-v2-explore`: training-data generator for the next Q model. It bids like `tree-bid-v2`,
 * but with probability `EXPLORE_PERCENT` % it moves the chosen bid by -2, -1, +1 or +2 tricks
 * (clamped to 0..cards, then the nearest legal bid, so the forbidden dealer bid is never chosen).
 * Reads only the seat rng. Not meant for games.
 */

const OFFSETS: readonly number[] = [-2, -1, 1, 2];

/** Wraps the `tree-bid-v2` strategy `base`; plays exactly like it. */
export function createQExploreBidStrategy(base: AIStrategy): AIStrategy {
  return {
    name: 'tree-bid-v2-explore',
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
      if (best === null) throw new Error('tree-bid-v2-explore: no legal bid move');
      return best;
    },
  };
}
