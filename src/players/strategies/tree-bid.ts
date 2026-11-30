import { cardId } from '@/src/domain/cards';
import type { LegalMove, PlayerView } from '@/src/domain/types';
import { bidFeatures, type BidInput } from '../features/bid-features';
import { walkTree, type BidTreeModel } from '../models/bid-tree-model';
import type { AIStrategy } from '../player';
import { chooseToBidPlay, rankValue } from './baseline';

/*
 * `tree-bid-v1` (spec 15 §4.6): bids from a decision tree (FR-1551), plays exactly like
 * `baseline-v1-tobid` (FR-1552). `createTreeBidStrategy(model)` takes an already validated model
 * (`parseBidTreeModel`), so tests and `pnpm eval-bids --model` can inject any model.
 */

/** The `BidInput` of §7.5 for the seat that is about to bid. */
function bidInput(view: PlayerView): BidInput {
  return {
    n_players: view.seats.length,
    cards_dealt: view.yourHand.length,
    dealer: view.dealer,
    seat: view.you ?? -1,
    trump_card: view.trumpCard === null ? null : cardId(view.trumpCard),
    your_hand: view.yourHand.map(cardId),
    bids_so_far: view.seats.map((s) => s.bid),
  };
}

/** The legal bid nearest to `target`; ties go to the higher `tricks` (FR-1551). */
function nearestBid(moves: LegalMove[], target: number): LegalMove {
  let best: LegalMove | null = null;
  let bestTricks = 0;
  for (const candidate of moves) {
    if (candidate.move.type !== 'bid') continue;
    const tricks = candidate.move.tricks;
    if (best === null) {
      best = candidate;
      bestTricks = tricks;
      continue;
    }
    const d = Math.abs(tricks - target);
    const bd = Math.abs(bestTricks - target);
    if (d < bd || (d === bd && tricks > bestTricks)) {
      best = candidate;
      bestTricks = tricks;
    }
  }
  if (best === null) throw new Error('tree-bid-v1: no legal bid move');
  return best;
}

/** Builds the `tree-bid-v1` strategy around `model`. Makes no `rng` call. */
export function createTreeBidStrategy(model: BidTreeModel): AIStrategy {
  return {
    name: 'tree-bid-v1',
    choose(view, moves) {
      for (const card of view.yourHand) rankValue(card); // FR-1555: french-52 only
      if (!(moves.length > 0 && moves[0].move.type === 'bid')) return chooseToBidPlay(view, moves);
      const cardsDealt = view.yourHand.length;
      const pred = walkTree(model.tree, bidFeatures(bidInput(view)));
      const offset = model.calibration[String(cardsDealt)] ?? 0;
      const target = Math.min(Math.max(pred + offset, 0), cardsDealt);
      return nearestBid(moves, target);
    },
  };
}
