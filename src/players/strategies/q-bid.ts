import { cardId } from '@/src/domain/cards';
import type { LegalMove, PlayerView } from '@/src/domain/types';
import { type BidInput } from '../features/bid-features';
import { bidFeaturesV2 } from '../features/bid-features-v2';
import { type BidQModel, predictBidValues } from '../models/bid-q-model';
import type { AIStrategy } from '../player';
import { chooseToBidPlay, rankValue } from './baseline';

/*
 * `tree-bid-v2`: bids the legal bid with the highest predicted points under the Q model, plays its
 * cards like `baseline-v1-tobid`. Makes no `rng` call; ties go to the lower bid.
 */

/** The `BidInput` for the seat that is about to bid. */
export function bidInputOf(view: PlayerView): BidInput {
  return {
    n_players: view.seats.length,
    cards_dealt: view.yourHand.length,
    dealer: view.dealer ?? -1,
    seat: view.you ?? -1,
    trump_card: view.trumpCard === null ? null : cardId(view.trumpCard),
    your_hand: view.yourHand.map(cardId),
    bids_so_far: view.seats.map((s) => s.bid),
  };
}

export function createQBidStrategy(model: BidQModel, name = 'tree-bid-v2'): AIStrategy {
  return {
    name,
    choose(view, moves) {
      for (const card of view.yourHand) rankValue(card); // french-52 only
      if (!(moves.length > 0 && moves[0].move.type === 'bid')) return chooseToBidPlay(view, moves);
      const candidates: LegalMove[] = moves.filter((m) => m.move.type === 'bid');
      const bids = candidates.map((m) => (m.move.type === 'bid' ? m.move.tricks : 0));
      const values = predictBidValues(model, bidFeaturesV2(bidInputOf(view)), bids);
      let best = 0;
      for (let i = 1; i < candidates.length; i++) {
        if (values[i] > values[best] || (values[i] === values[best] && bids[i] < bids[best])) {
          best = i;
        }
      }
      return candidates[best];
    },
  };
}

/**
 * `tree-bid-v5`: one Q model per player count (3..6), each trained only on tables of that size.
 * Picks the model by the number of seats and otherwise behaves exactly like `createQBidStrategy`.
 */
export function createQBidByCountStrategy(
  models: Readonly<Record<number, BidQModel>>,
  name: string,
): AIStrategy {
  const byCount = new Map<number, AIStrategy>(
    Object.entries(models).map(([n, model]) => [Number(n), createQBidStrategy(model, name)]),
  );
  return {
    name,
    choose(view, moves, rng, knowledge) {
      const strategy = byCount.get(view.seats.length);
      if (!strategy) throw new Error(`${name}: no model for ${view.seats.length} players`);
      return strategy.choose(view, moves, rng, knowledge);
    },
  };
}
