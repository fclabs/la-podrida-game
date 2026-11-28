// VC-1316, VC-1317 (BR-1301): the options come only from the server's legal bids.
import { describe, expect, it } from 'vitest';
import { bidOptions } from '@/app/_client/bid-options';
import { bid, play } from './support/moves';

describe('bidOptions', () => {
  it('VC-1316: legal 0, 1, 3 with hand 3 gives 0..3 and a null moveId only for 2', () => {
    expect(bidOptions([bid(3), bid(0), bid(1)], 3)).toEqual([
      { tricks: 0, moveId: 'bid:0' },
      { tricks: 1, moveId: 'bid:1' },
      { tricks: 2, moveId: null },
      { tricks: 3, moveId: 'bid:3' },
    ]);
  });

  it('VC-1317: an empty hand lists only the legal bids', () => {
    expect(bidOptions([bid(1), bid(0)], 0)).toEqual([
      { tricks: 0, moveId: 'bid:0' },
      { tricks: 1, moveId: 'bid:1' },
    ]);
  });

  it('ignores plays and never drops a legal bid outside 0..handSize', () => {
    const options = bidOptions([play('2', 'S'), bid(0), bid(5)], 2);
    expect(options.map((o) => o.tricks)).toEqual([0, 1, 2, 5]);
    expect(options.filter((o) => o.moveId === null).map((o) => o.tricks)).toEqual([1, 2]);
  });

  it('gives nothing without legal bids and an empty hand', () => {
    expect(bidOptions([play('2', 'S')], 0)).toEqual([]);
  });
});
