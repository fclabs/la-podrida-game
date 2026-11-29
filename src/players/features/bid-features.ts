import type { Card } from '@/src/domain/cards';
import { estimateTricks, rankValue } from '../strategies/baseline';

/*
 * The bid features of spec 15 §7.5 (`FEATURES_VERSION = 1`). The Python side (`features.py`) must
 * reproduce `bidFeatures` within 1e-9 on `tests/fixtures/bid-features.json` (FR-1533).
 */

/** Version of the feature definitions (BR-1507); also a field of the model file. */
export const FEATURES_VERSION = 1;

/** The 29 feature names, in the §7.5 order (the order of `bidFeatures`'s result). */
export const FEATURE_NAMES: readonly string[] = Object.freeze([
  'n_players',
  'cards_dealt',
  'pos',
  'is_dealer',
  'bidders_left',
  'has_trump',
  'fair_share',
  'sum_bids_before',
  'tricks_unclaimed',
  'unclaimed_per_bidder',
  'max_bid_before',
  'mean_bid_before',
  'n_zero_bids_before',
  'forbidden_bid',
  'n_trumps',
  'top_trump_rank',
  'n_trumps_high',
  'n_aces_off',
  'n_kings_off',
  'n_queens_off',
  'n_kings_alone',
  'n_voids',
  'n_singletons',
  'n_doubletons',
  'longest_suit',
  'longest_off_suit',
  'hcp',
  'est_baseline',
  'n_top_in_suit',
]);

/** The suits of the french-52 deck, the only deck the bid model supports. */
const SUITS: readonly string[] = ['S', 'H', 'D', 'C'];

/** High-card points of §7.5 feature 27. */
const HCP: Readonly<Record<number, number>> = { 14: 4, 13: 3, 12: 2, 11: 1 };

/** The one input of the feature functions; the names are the dataset columns (snake_case). */
export interface BidInput {
  /** `len(bids_so_far)`. */
  n_players: number;
  /** Cards dealt to each seat this hand. */
  cards_dealt: number;
  dealer: number;
  seat: number;
  /** Card id (`<rank><suit>`, e.g. `10S`) or `null` on a no-trump hand. */
  trump_card: string | null;
  your_hand: readonly string[];
  /** Per seat, `null` if the seat has not bid yet. */
  bids_so_far: readonly (number | null)[];
}

function parseId(id: string): Card {
  return { suit: id.slice(-1), rank: id.slice(0, -1) };
}

/** The 29 features of `input`, in `FEATURE_NAMES` order. Throws `UnsupportedDeckError` off french-52. */
export function bidFeatures(input: BidInput): number[] {
  const n = input.n_players;
  const D = input.cards_dealt;
  const pos = (((input.seat - input.dealer - 1) % n) + n) % n;
  const isDealer = pos === n - 1;
  const bidders_left = n - 1 - pos;
  const trumpSuit = input.trump_card === null ? null : input.trump_card.slice(-1);

  const before = input.bids_so_far.filter((b): b is number => b !== null);
  const sumBefore = before.reduce((a, b) => a + b, 0);
  const unclaimed = D - sumBefore;
  const forbidden = isDealer && unclaimed >= 0 && unclaimed <= D ? unclaimed : -1;

  const hand = input.your_hand.map(parseId);
  const rank = hand.map(rankValue);
  const bySuit = new Map<string, number[]>(SUITS.map((s) => [s, []]));
  hand.forEach((card, i) => bySuit.get(card.suit)?.push(rank[i]));

  let nTrumps = 0;
  let topTrump = 0;
  let nTrumpsHigh = 0;
  let acesOff = 0;
  let kingsOff = 0;
  let queensOff = 0;
  let hcp = 0;
  hand.forEach((card, i) => {
    const r = rank[i];
    hcp += HCP[r] ?? 0;
    if (card.suit === trumpSuit) {
      nTrumps += 1;
      topTrump = Math.max(topTrump, r);
      if (r >= 11) nTrumpsHigh += 1;
    } else if (r === 14) acesOff += 1;
    else if (r === 13) kingsOff += 1;
    else if (r === 12) queensOff += 1;
  });

  let kingsAlone = 0;
  let voids = 0;
  let singletons = 0;
  let doubletons = 0;
  let longest = 0;
  let longestOff = 0;
  let topInSuit = 0;
  for (const [suit, ranks] of bySuit) {
    const len = ranks.length;
    if (len === 0) voids += 1;
    if (len === 1) singletons += 1;
    if (len === 2) doubletons += 1;
    longest = Math.max(longest, len);
    if (suit !== trumpSuit) {
      longestOff = Math.max(longestOff, len);
      if (len === 1 && ranks[0] === 13) kingsAlone += 1;
    }
    if (ranks.includes(14)) topInSuit += 1;
  }

  return [
    n,
    D,
    pos,
    isDealer ? 1 : 0,
    bidders_left,
    trumpSuit === null ? 0 : 1,
    D / n,
    sumBefore,
    unclaimed,
    unclaimed / (bidders_left + 1),
    before.length === 0 ? 0 : Math.max(...before),
    before.length === 0 ? 0 : sumBefore / before.length,
    before.filter((b) => b === 0).length,
    forbidden,
    nTrumps,
    topTrump,
    nTrumpsHigh,
    acesOff,
    kingsOff,
    queensOff,
    kingsAlone,
    voids,
    singletons,
    doubletons,
    longest,
    longestOff,
    hcp,
    estimateTricks(hand, trumpSuit),
    topInSuit,
  ];
}
