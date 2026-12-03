// Spec 18 VC-1804 (TypeScript half) and VC-1805: the v3 bid features by hand and against the fixture.
import { describe, expect, it } from 'vitest';
import type { BidInput } from '@/src/players/features/bid-features';
import {
  bidFeaturesV2,
  bidCandidateFeatures,
  FEATURE_NAMES_V2,
  BID_FEATURE_NAMES,
} from '@/src/players/features/bid-features-v2';
import {
  FEATURES_V3_VERSION,
  FEATURE_NAMES_V3,
  SITUATION_NAMES_V3,
  bidCandidateFeaturesV3,
  bidFeaturesV3,
} from '@/src/players/features/bid-features-v3';
import fixture from '@/tests/fixtures/bid-q4-features.json';

function make(over: Partial<BidInput>): BidInput {
  return {
    n_players: 4,
    cards_dealt: 5,
    dealer: 3,
    seat: 0,
    trump_card: '5D',
    your_hand: ['AS', 'KS', 'AH', 'KH', 'QH'],
    bids_so_far: [null, null, null, null],
    ...over,
  };
}

function named(input: BidInput): Record<string, number> {
  const values = bidFeaturesV3(input);
  return Object.fromEntries(SITUATION_NAMES_V3.map((name, i) => [name, values[i]]));
}

describe('constants', () => {
  it('has version 3 and 49 distinct names in the decided order', () => {
    expect(FEATURES_V3_VERSION).toBe(3);
    expect(FEATURE_NAMES_V3).toHaveLength(49);
    expect(new Set(FEATURE_NAMES_V3).size).toBe(49);
    expect(FEATURE_NAMES_V3.slice(0, 38)).toEqual([...FEATURE_NAMES_V2]);
    expect(FEATURE_NAMES_V3.slice(38, 44)).toEqual([
      'trump_run',
      'top_trump_run',
      'n_ak_suits',
      'n_low_cards',
      'bid_spread_before',
      'last_bid_before',
    ]);
    expect(FEATURE_NAMES_V3.slice(44)).toEqual([...BID_FEATURE_NAMES]);
  });
});

describe('VC-1805 definitions', () => {
  it('counts off-suits holding both ace and king', () => {
    expect(named(make({})).n_ak_suits).toBe(2);
    expect(named(make({ trump_card: '5S' })).n_ak_suits).toBe(1);
    expect(named(make({ trump_card: null })).n_ak_suits).toBe(2);
  });

  it('measures the unbroken run from the ace in trumps', () => {
    const top = (hand: string[]) =>
      named(make({ cards_dealt: 3, your_hand: hand, trump_card: '2D' })).top_trump_run;
    expect(top(['AD', 'KD', 'JD'])).toBe(2);
    expect(top(['KD', 'QD', 'JD'])).toBe(0);
    expect(top(['AD', 'KD', 'QD'])).toBe(3);
  });

  it('measures the longest run of consecutive trump ranks', () => {
    const run = (hand: string[]) =>
      named(make({ cards_dealt: hand.length, your_hand: hand, trump_card: '2D' })).trump_run;
    expect(run(['AD', 'KD', 'JD'])).toBe(2);
    expect(run(['10D', 'JD', 'QD', '2D', 'AS'])).toBe(3);
    expect(run(['AS', 'KS'])).toBe(0);
  });

  it('counts ranks 2..6', () => {
    const f = named(make({ your_hand: ['2S', '6H', '7D', '10C', 'AC'] }));
    expect(f.n_low_cards).toBe(2);
  });

  it('computes the population spread of the earlier bids', () => {
    expect(named(make({})).bid_spread_before).toBe(0);
    expect(named(make({ seat: 1, bids_so_far: [2, null, null, null] })).bid_spread_before).toBe(0);
    const two = named(make({ seat: 2, bids_so_far: [1, 3, null, null] }));
    expect(two.bid_spread_before).toBeCloseTo(1, 12);
  });

  it('reports the bid of the seat just before', () => {
    expect(named(make({})).last_bid_before).toBe(0);
    expect(named(make({ seat: 1, bids_so_far: [2, null, null, null] })).last_bid_before).toBe(2);
    expect(named(make({ seat: 2, bids_so_far: [1, 3, null, null] })).last_bid_before).toBe(3);
    // Dealer is seat 3 so seat 0 bids first even though seat 3 is the seat before it.
    expect(named(make({ seat: 0, bids_so_far: [null, null, null, null] })).last_bid_before).toBe(0);
  });

  it('gives 0 trump runs on a no-trump hand', () => {
    const f = named(make({ trump_card: null }));
    expect(f.trump_run).toBe(0);
    expect(f.top_trump_run).toBe(0);
  });
});

describe('VC-1804 fixture', () => {
  const rows = fixture.rows as { input: BidInput; bid: number; x: number[] }[];

  it('has the version, the names, enough rows and the required coverage', () => {
    expect(fixture.features_version).toBe(FEATURES_V3_VERSION);
    expect(fixture.names).toEqual([...FEATURE_NAMES_V3]);
    expect(rows.length).toBeGreaterThanOrEqual(200);
    for (const n of [3, 4, 5, 6]) expect(rows.some((r) => r.input.n_players === n)).toBe(true);
    expect(rows.some((r) => r.input.trump_card === null)).toBe(true);
    expect(rows.some((r) => r.x[2] === 0)).toBe(true);
    expect(rows.some((r) => r.x[3] === 1)).toBe(true);
  });

  it('matches bidFeaturesV3 and bidCandidateFeaturesV3 within 1e-9 on every row', () => {
    for (const row of rows) {
      const s = bidFeaturesV3(row.input);
      const got = [...s, ...bidCandidateFeaturesV3(s, row.bid)];
      expect(got).toHaveLength(49);
      got.forEach((value, i) => expect(Math.abs(value - row.x[i])).toBeLessThanOrEqual(1e-9));
    }
  });

  it('keeps every v2 value at its v2 name', () => {
    for (const row of rows) {
      const s = bidFeaturesV3(row.input);
      const v2 = bidFeaturesV2(row.input);
      expect(s.slice(0, 38)).toEqual(v2);
      expect(bidCandidateFeaturesV3(s, row.bid)).toEqual(bidCandidateFeatures(v2, row.bid));
      expect(row.x.slice(44)).toEqual(bidCandidateFeatures(v2, row.bid));
    }
  });
});
