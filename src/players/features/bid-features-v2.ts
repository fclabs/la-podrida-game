import { rankValue } from '../strategies/baseline';
import type { Card } from '@/src/domain/cards';
import { type BidInput, FEATURE_NAMES, bidFeatures } from './bid-features';

/*
 * The v2 feature set (`FEATURES_V2_VERSION = 2`) of the bid-value model `tree-bid-v2` (Q model).
 * It is the 29 v1 features (unchanged) followed by 9 extra ones, and a model input is that vector
 * plus 5 features that depend on the candidate bid. The Python side (`features_v2.py`) must
 * reproduce every function here within 1e-9 on `tests/fixtures/bid-features-v2.json`.
 */

export const FEATURES_V2_VERSION = 2;

/** The 9 features added to the v1 29, in order. */
export const EXTRA_FEATURE_NAMES: readonly string[] = Object.freeze([
  'trump_card_rank',
  'second_trump_rank',
  'outstanding_higher_trumps',
  'second_longest_suit',
  'mean_rank',
  'est_minus_unclaimed',
  'est_minus_fair',
  'bids_vs_fair',
  'n_ten_plus',
]);

/** The 5 per-candidate-bid features appended after the 38 situation features. */
export const BID_FEATURE_NAMES: readonly string[] = Object.freeze([
  'bid',
  'bid_minus_est',
  'bid_minus_unclaimed_pb',
  'bid_minus_fair',
  'bid_ratio',
]);

/** The 38 situation feature names (v1 followed by the extras). */
export const FEATURE_NAMES_V2: readonly string[] = Object.freeze([
  ...FEATURE_NAMES,
  ...EXTRA_FEATURE_NAMES,
]);

const IDX = Object.fromEntries(FEATURE_NAMES.map((n, i) => [n, i])) as Record<string, number>;
const SUITS: readonly string[] = ['S', 'H', 'D', 'C'];

function parseId(id: string): Card {
  return { suit: id.slice(-1), rank: id.slice(0, -1) };
}

/** The 38 situation features of `input` (v1 order, then the extras). */
export function bidFeaturesV2(input: BidInput): number[] {
  const base = bidFeatures(input);
  const trumpSuit = input.trump_card === null ? null : input.trump_card.slice(-1);
  const hand = input.your_hand.map(parseId);
  const ranks = hand.map(rankValue);

  const trumpRanks: number[] = [];
  const lengths = new Map<string, number>(SUITS.map((s) => [s, 0]));
  let rankSum = 0;
  let tenPlus = 0;
  hand.forEach((card, i) => {
    lengths.set(card.suit, (lengths.get(card.suit) ?? 0) + 1);
    rankSum += ranks[i];
    if (ranks[i] >= 10) tenPlus += 1;
    if (card.suit === trumpSuit) trumpRanks.push(ranks[i]);
  });
  trumpRanks.sort((a, b) => b - a);

  const turnedRank = input.trump_card === null ? 0 : rankValue(parseId(input.trump_card));
  const top = trumpRanks.length > 0 ? trumpRanks[0] : 0;
  const outstanding = trumpRanks.length === 0 ? 0 : 14 - top - (turnedRank > top ? 1 : 0);
  const sortedLengths = [...lengths.values()].sort((a, b) => b - a);

  const est = base[IDX.est_baseline];
  return [
    ...base,
    turnedRank,
    trumpRanks.length >= 2 ? trumpRanks[1] : 0,
    outstanding,
    sortedLengths[1],
    rankSum / input.cards_dealt,
    est - base[IDX.tricks_unclaimed],
    est - base[IDX.fair_share],
    base[IDX.sum_bids_before] - base[IDX.pos] * base[IDX.fair_share],
    tenPlus,
  ];
}

/** The 5 features that depend on the candidate `bid`, given the 38 situation features. */
export function bidCandidateFeatures(x: readonly number[], bid: number): number[] {
  return [
    bid,
    bid - x[IDX.est_baseline],
    bid - x[IDX.unclaimed_per_bidder],
    bid - x[IDX.fair_share],
    bid / x[IDX.cards_dealt],
  ];
}
