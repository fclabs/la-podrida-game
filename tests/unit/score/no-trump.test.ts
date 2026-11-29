// Scoring never reads the trump (spec 14 FR-1427, VC-1427): a HandResult with `trumpSuit: null`
// scores exactly like the same bids and tricks with a trump suit.
import { describe, expect, it } from 'vitest';
import type { HandResult } from '@/src/domain/types';
import { evaluate, scoreHand } from '@/src/score/score-engine';
import { LEGACY_PRESETS } from '../support/legacy-presets';
import { makeState, result } from './helpers';

const RULES = LEGACY_PRESETS['argentina-fidepo'];

const withTrump = (r: HandResult, trumpSuit: string | null): HandResult => ({ ...r, trumpSuit });

describe('VC-1427 null trump scores like any trump', () => {
  const hands = [
    result(0, 17, [5, 1, 10], [5, 1, 11]),
    result(1, 16, [4, 3, 8], [4, 4, 8]),
    result(2, 15, [2, 6, 7], [3, 5, 7]),
  ];

  it('scoreHand gives identical points and made flags', () => {
    for (const hand of hands) {
      expect(scoreHand(RULES, withTrump(hand, null))).toEqual(
        scoreHand(RULES, withTrump(hand, 'S')),
      );
    }
  });

  it('evaluate gives identical points, made flags, totals and ranking', () => {
    const board = (trump: string | null) =>
      evaluate(makeState({ completedHands: hands.map((h) => withTrump(h, trump)) }));
    expect(board(null)).toEqual(board('S'));
    expect(board(null).ranking).toHaveLength(3);
  });
});
