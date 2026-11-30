// Spec 15 VC-1533 (TypeScript half): the bid features of §7.5 against the shared fixture and by hand.
import { describe, expect, it } from 'vitest';
import {
  type BidInput,
  FEATURES_VERSION,
  FEATURE_NAMES,
  bidFeatures,
} from '@/src/players/features/bid-features';
import { UnsupportedDeckError } from '@/src/players/strategies/baseline';
import fixture from '@/tests/fixtures/bid-features.json';

function named(input: BidInput): Record<string, number> {
  const values = bidFeatures(input);
  return Object.fromEntries(FEATURE_NAMES.map((name, i) => [name, values[i]]));
}

describe('BR-1507 constants', () => {
  it('has FEATURES_VERSION 1 and 29 distinct names', () => {
    expect(FEATURES_VERSION).toBe(1);
    expect(FEATURE_NAMES).toHaveLength(29);
    expect(new Set(FEATURE_NAMES).size).toBe(29);
  });
});

describe('VC-1533 fixture', () => {
  const rows = fixture.rows as { input: BidInput; features: number[] }[];

  it('has the version, the names and 200 rows', () => {
    expect(fixture.features_version).toBe(FEATURES_VERSION);
    expect(fixture.feature_names).toEqual([...FEATURE_NAMES]);
    expect(rows).toHaveLength(200);
  });

  it('matches bidFeatures within 1e-9 on every row', () => {
    for (const row of rows) {
      const got = bidFeatures(row.input);
      expect(got).toHaveLength(29);
      got.forEach((value, i) =>
        expect(Math.abs(value - row.features[i])).toBeLessThanOrEqual(1e-9),
      );
    }
  });

  it('covers no-trump, dealer forbidden bids, hand sizes 1 and max, and null bids', () => {
    const sizes = rows.map((r) => r.input.cards_dealt);
    expect(rows.some((r) => r.input.trump_card === null)).toBe(true);
    expect(rows.some((r) => r.features[FEATURE_NAMES.indexOf('forbidden_bid')] >= 0)).toBe(true);
    expect(sizes).toContain(1);
    expect(sizes).toContain(10); // 5 players, french-52: the maximum hand
    expect(rows.some((r) => r.input.bids_so_far.includes(null))).toBe(true);
  });
});

describe('VC-1533 hand-computed cases', () => {
  const base = {
    n_players: 5,
    cards_dealt: 3,
    dealer: 4,
    seat: 0,
    trump_card: '5H',
    your_hand: ['AH', '2S', 'KC'],
    bids_so_far: [null, null, null, null, null],
  } satisfies BidInput;

  it('a 3-card hand with a trump ace, first bidder', () => {
    const f = named(base);
    expect(f).toMatchObject({
      n_players: 5,
      cards_dealt: 3,
      pos: 0,
      is_dealer: 0,
      bidders_left: 4,
      has_trump: 1,
      sum_bids_before: 0,
      tricks_unclaimed: 3,
      max_bid_before: 0,
      mean_bid_before: 0,
      n_zero_bids_before: 0,
      forbidden_bid: -1,
      n_trumps: 1,
      top_trump_rank: 14,
      n_trumps_high: 1,
      n_aces_off: 0,
      n_kings_off: 1,
      n_queens_off: 0,
      n_kings_alone: 1,
      n_voids: 1, // diamonds
      n_singletons: 3,
      n_doubletons: 0,
      longest_suit: 1,
      longest_off_suit: 1,
      hcp: 7,
      n_top_in_suit: 1,
    });
    expect(f.fair_share).toBeCloseTo(0.6, 12);
    expect(f.unclaimed_per_bidder).toBeCloseTo(3 / 5, 12);
    // trump ace 0.1 + 0.9 = 1.0, off-suit king 0.4, deuce 0
    expect(f.est_baseline).toBeCloseTo(1.4, 12);
  });

  it('a no-trump hand: has_trump 0, n_trumps 0, every ace counts as off-suit', () => {
    const f = named({ ...base, trump_card: null, your_hand: ['AH', 'AS', 'QS'] });
    expect(f).toMatchObject({
      has_trump: 0,
      n_trumps: 0,
      top_trump_rank: 0,
      n_trumps_high: 0,
      n_aces_off: 2,
      n_queens_off: 1,
      longest_suit: 2,
      longest_off_suit: 2,
      n_top_in_suit: 2,
      hcp: 10,
    });
    expect(f.est_baseline).toBeCloseTo(0.75 + 0.75 + 0.2, 12);
  });

  it('the dealer with bids summing to D - 1 has forbidden_bid 1; a non-dealer has -1', () => {
    const dealer = named({ ...base, seat: 4, bids_so_far: [1, 0, 1, 0, null] });
    expect(dealer).toMatchObject({ pos: 4, is_dealer: 1, bidders_left: 0, tricks_unclaimed: 1 });
    expect(dealer.forbidden_bid).toBe(1);
    expect(dealer.unclaimed_per_bidder).toBe(1);
    expect(dealer.mean_bid_before).toBe(0.5);
    expect(dealer.n_zero_bids_before).toBe(2);
    expect(dealer.max_bid_before).toBe(1);
    const other = named({ ...base, seat: 3, bids_so_far: [1, 0, 1, null, null] });
    expect(other.forbidden_bid).toBe(-1);
  });

  it('the dealer whose unclaimed tricks are outside 0..D has forbidden_bid -1', () => {
    const over = named({ ...base, seat: 4, bids_so_far: [2, 2, 0, 0, null] });
    expect(over.tricks_unclaimed).toBe(-1);
    expect(over.forbidden_bid).toBe(-1);
  });

  it('pos wraps around the table', () => {
    expect(named({ ...base, dealer: 3, seat: 4 }).pos).toBe(0);
    expect(named({ ...base, dealer: 3, seat: 0 }).pos).toBe(1);
    expect(named({ ...base, dealer: 3, seat: 3 }).pos).toBe(4);
  });

  it('counts shape and honors: voids, doubletons, trump high cards, longest suits', () => {
    const f = named({
      ...base,
      cards_dealt: 6,
      trump_card: 'JS',
      your_hand: ['JS', 'QS', '4S', 'AH', 'KH', '9C'],
    });
    expect(f).toMatchObject({
      n_trumps: 3,
      top_trump_rank: 12,
      n_trumps_high: 2,
      n_aces_off: 1,
      n_kings_off: 1,
      n_kings_alone: 0,
      n_voids: 1,
      n_singletons: 1,
      n_doubletons: 1,
      longest_suit: 3,
      longest_off_suit: 2,
      hcp: 1 + 2 + 4 + 3,
      n_top_in_suit: 1,
    });
  });

  it('rejects a card outside the french-52 deck', () => {
    expect(() => bidFeatures({ ...base, your_hand: ['RO'] })).toThrow(UnsupportedDeckError);
  });
});
