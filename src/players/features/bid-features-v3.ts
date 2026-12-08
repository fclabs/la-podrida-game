import { rankValue } from '../strategies/baseline';
import type { Card } from '@/src/domain/cards';
import type { BidInput } from './bid-features';
import {
  BID_FEATURE_NAMES,
  FEATURE_NAMES_V2,
  bidCandidateFeatures,
  bidFeaturesV2,
} from './bid-features-v2';

/*
 * The v3 feature set (`FEATURES_V3_VERSION = 3`) of the bid-value model `tree-bid-v4` (spec 18 §7.2).
 * A model input has 49 numbers: the 38 situation features of v2, six new situation features, then
 * the 5 candidate-dependent features of v2 (so the situation vector `x` is built once and only the
 * tail changes per candidate bid). The Python side (`features_v3.py`) must reproduce every function
 * here within 1e-9 on `tests/fixtures/bid-q4-features.json`.
 */

export const FEATURES_V3_VERSION = 3;

/** The six features added to the 38 situation features of v2, in order (positions 39..44). */
export const EXTRA_FEATURE_NAMES_V3: readonly string[] = Object.freeze([
  'trump_run',
  'top_trump_run',
  'n_ak_suits',
  'n_low_cards',
  'bid_spread_before',
  'last_bid_before',
]);

/** The 44 situation feature names: the 38 of v2, then the six new ones. */
export const SITUATION_NAMES_V3: readonly string[] = Object.freeze([
  ...FEATURE_NAMES_V2,
  ...EXTRA_FEATURE_NAMES_V3,
]);

/** The 49 model input names: situation features, then the 5 candidate-dependent ones. */
export const FEATURE_NAMES_V3: readonly string[] = Object.freeze([
  ...SITUATION_NAMES_V3,
  ...BID_FEATURE_NAMES,
]);

const SUITS: readonly string[] = ['S', 'H', 'D', 'C'];
const ACE = 14;
const LOW_MAX = 6;

function parseId(id: string): Card {
  return { suit: id.slice(-1), rank: id.slice(0, -1) };
}

/** Length of the longest run of consecutive values in `ranks` (distinct, any order). */
function longestRun(ranks: readonly number[]): number {
  const sorted = [...new Set(ranks)].sort((a, b) => a - b);
  let best = 0;
  let run = 0;
  sorted.forEach((r, i) => {
    run = i > 0 && r === sorted[i - 1] + 1 ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

/** The 44 situation features of `input` (v2's 38, then the six new ones). */
export function bidFeaturesV3(input: BidInput): number[] {
  const trumpSuit = input.trump_card === null ? null : input.trump_card.slice(-1);
  const hand = input.your_hand.map(parseId);
  const trumpRanks: number[] = [];
  const bySuit = new Map<string, Set<number>>(SUITS.map((s) => [s, new Set<number>()]));
  let low = 0;
  for (const card of hand) {
    const r = rankValue(card);
    bySuit.get(card.suit)?.add(r);
    if (card.suit === trumpSuit) trumpRanks.push(r);
    if (r <= LOW_MAX) low += 1;
  }

  let topRun = 0;
  while (trumpRanks.includes(ACE - topRun)) topRun += 1;

  let akSuits = 0;
  for (const [suit, ranks] of bySuit) {
    if (suit !== trumpSuit && ranks.has(14) && ranks.has(13)) akSuits += 1;
  }

  const before = input.bids_so_far.filter((b): b is number => b !== null);
  const mean = before.length === 0 ? 0 : before.reduce((a, b) => a + b, 0) / before.length;
  const spread =
    before.length < 2
      ? 0
      : Math.sqrt(before.reduce((a, b) => a + (b - mean) ** 2, 0) / before.length);

  const n = input.n_players;
  const pos = (((input.seat - input.dealer - 1) % n) + n) % n;
  const previous = input.bids_so_far[(input.seat - 1 + n) % n] ?? 0;

  return [
    ...bidFeaturesV2(input),
    longestRun(trumpRanks),
    topRun,
    akSuits,
    low,
    spread,
    pos === 0 ? 0 : previous,
  ];
}

/** The 5 features that depend on the candidate `bid`, given the situation features `x` (44 or 38). */
export function bidCandidateFeaturesV3(x: readonly number[], bid: number): number[] {
  return bidCandidateFeatures(x, bid);
}
