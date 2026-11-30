import type { LegalMove } from '@/src/domain/types';
import { bidFeatures } from '../features/bid-features';
import { type BidTreeModel, walkTree } from '../models/bid-tree-model';
import type { AIStrategy } from '../player';
import { bidInputOf } from './q-bid';
import { chooseToBidPlay, rankValue } from './baseline';

/*
 * `tree-bid-v1-explore`: training-data generator for the Q model. It bids like `tree-bid-v1`, but
 * with probability `EXPLORE_PERCENT` % it moves the target by -2, -1, +1 or +2 tricks, so the data
 * shows what happens when a seat bids away from the best guess. Plays `to-bid`. Not meant for games.
 */

export const EXPLORE_PERCENT = 40;
const OFFSETS: readonly number[] = [-2, -1, 1, 2];

export function createExploreBidStrategy(model: BidTreeModel): AIStrategy {
  return {
    name: 'tree-bid-v1-explore',
    choose(view, moves, rng) {
      for (const card of view.yourHand) rankValue(card);
      if (!(moves.length > 0 && moves[0].move.type === 'bid')) return chooseToBidPlay(view, moves);
      const cards = view.yourHand.length;
      const pred = walkTree(model.tree, bidFeatures(bidInputOf(view)));
      let target = Math.min(Math.max(pred + (model.calibration[String(cards)] ?? 0), 0), cards);
      if (rng.int(0, 99) < EXPLORE_PERCENT) {
        target = Math.min(Math.max(target + OFFSETS[rng.int(0, OFFSETS.length - 1)], 0), cards);
      }
      let best: LegalMove | null = null;
      let bestTricks = 0;
      for (const m of moves) {
        if (m.move.type !== 'bid') continue;
        const t = m.move.tricks;
        if (best === null || Math.abs(t - target) < Math.abs(bestTricks - target)) {
          best = m;
          bestTricks = t;
        }
      }
      if (best === null) throw new Error('tree-bid-v1-explore: no legal bid move');
      return best;
    },
  };
}
