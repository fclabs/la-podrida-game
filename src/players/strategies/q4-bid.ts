import type { LegalMove } from '@/src/domain/types';
import { bidFeaturesV3 } from '../features/bid-features-v3';
import { type BidQ4Model, predictBidScores } from '../models/bid-q4-model';
import type { AIStrategy } from '../player';
import { chooseToBidPlay, rankValue } from './baseline';
import { bidInputOf } from './q-bid';

/*
 * `tree-bid-v4`: bids the legal bid with the highest `T + 10 x made-probability` under the
 * two-head model, plays its cards like `baseline-v1-tobid`. Makes no `rng` call; ties go to the
 * lower bid. `playPolicy` carries the play policy the model was trained for (BR-1801).
 */
export function createQ4BidStrategy(model: BidQ4Model, name = 'tree-bid-v4'): AIStrategy {
  return {
    name,
    playPolicy: model.play_policy,
    choose(view, moves) {
      for (const card of view.yourHand) rankValue(card); // french-52 only
      if (!(moves.length > 0 && moves[0].move.type === 'bid')) return chooseToBidPlay(view, moves);
      const candidates: LegalMove[] = moves.filter((m) => m.move.type === 'bid');
      const bids = candidates.map((m) => (m.move.type === 'bid' ? m.move.tricks : 0));
      const scores = predictBidScores(model, bidFeaturesV3(bidInputOf(view)), bids);
      let best = 0;
      for (let i = 1; i < candidates.length; i++) {
        if (scores[i] > scores[best] || (scores[i] === scores[best] && bids[i] < bids[best])) {
          best = i;
        }
      }
      return candidates[best];
    },
  };
}
