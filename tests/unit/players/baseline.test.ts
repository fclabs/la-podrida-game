// baseline-v1 and baseline-v1-tobid (spec 15 FR-1500..FR-1506, FR-1555; VC-1500..VC-1506, VC-1553,
// VC-1558 baseline half; BR-1501 golden pins).
import { describe, expect, it } from 'vitest';
import { parseCard } from '@/src/domain/cards';
import type { Card } from '@/src/domain/cards';
import { FRENCH_52 } from '@/src/domain/decks';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { checkInvariants } from '@/src/engine/invariants';
import { createPlayers, getStrategy } from '@/src/players/registry';
import {
  BASELINE_V1,
  UnsupportedDeckError,
  baselineStrategy,
  baselineToBidStrategy,
  estimateTricks,
  fnv1a32,
  playMode,
  roundHalfUp,
  winProbability,
} from '@/src/players/strategies/baseline';
import { runAiLoop } from '@/src/service/ai-loop';
import { createLedger } from '@/tests/sim/ledger';

const hand = (...ids: string[]): Card[] => ids.map((id) => parseCard(id, FRENCH_52));

const stubRng = (value: number): Rng & { calls: number } => ({
  calls: 0,
  int(this: { calls: number }) {
    this.calls++;
    return value;
  },
  shuffle: <T>(items: readonly T[]) => [...items],
});

const bidMoves = (...tricks: number[]): LegalMove[] =>
  tricks.map((t) => ({ id: `bid:${t}`, move: { type: 'bid', seat: 0, tricks: t } }));

const playMoves = (...ids: string[]): LegalMove[] =>
  ids.map((id) => ({ id: `play:${id}`, move: { type: 'play', seat: 0, card: hand(id)[0] } }));

interface ViewOptions {
  trump?: string | null;
  gameId?: string;
  handIndex?: number;
  bid?: number;
  tricksWon?: number;
  trick?: [number, string][];
}

function view(cards: Card[], o: ViewOptions = {}): PlayerView {
  return {
    gameId: o.gameId ?? 'g',
    handIndex: o.handIndex ?? 0,
    you: 0,
    yourHand: cards,
    trumpCard: o.trump == null ? null : hand(o.trump)[0],
    seats: [
      {
        seat: 0,
        name: 'a',
        kind: 'ai',
        cardCount: cards.length,
        bid: o.bid ?? null,
        tricksWon: o.tricksWon ?? 0,
      },
      { seat: 1, name: 'b', kind: 'ai', cardCount: cards.length, bid: null, tricksWon: 0 },
    ],
    currentTrick: (o.trick ?? []).map(([seat, id]) => ({ seat, card: hand(id)[0] })),
  } as unknown as PlayerView;
}

/** A hand index and seat where `playMode` is `natural` / `to-bid` for game id `g`. */
function findMode(mode: 'natural' | 'to-bid'): number {
  for (let h = 0; h < 100; h++) if (playMode('g', h, 0) === mode) return h;
  throw new Error('no hand index found');
}

const A_HAND = hand('AS', 'KS', 'AH');

describe('winProbability and estimateTricks (§7.1)', () => {
  it('follows the table', () => {
    expect(winProbability(hand('2C')[0], 'C')).toBeCloseTo(0.1, 12);
    expect(winProbability(hand('AC')[0], 'C')).toBeCloseTo(1, 12);
    expect(winProbability(hand('AS')[0], 'C')).toBe(BASELINE_V1.offAce);
    expect(winProbability(hand('KS')[0], 'C')).toBe(BASELINE_V1.offKing);
    expect(winProbability(hand('QS')[0], 'C')).toBe(BASELINE_V1.offQueen);
    expect(winProbability(hand('JS')[0], 'C')).toBe(0);
    expect(winProbability(hand('AC')[0], null)).toBe(0.75);
    expect(estimateTricks(A_HAND, 'C')).toBeCloseTo(1.9, 12);
  });

  it('roundHalfUp rounds halves up', () => {
    expect([roundHalfUp(1.5), roundHalfUp(1.49), roundHalfUp(2.5), roundHalfUp(0)]).toEqual([
      2, 1, 3, 0,
    ]);
  });
});

describe('VC-1500..VC-1502 bids', () => {
  const v = view(A_HAND, { trump: '5C' });
  it('VC-1500: jitter 0 bids the rounded estimate (2) and draws exactly once', () => {
    const rng = stubRng(0);
    expect(baselineStrategy.choose(v, bidMoves(0, 1, 2, 3), rng).id).toBe('bid:2');
    expect(rng.calls).toBe(1);
  });

  it('VC-1501: +1 and -1 jitter, and the dealer tie goes to the lower bid', () => {
    expect(baselineStrategy.choose(v, bidMoves(0, 1, 2, 3), stubRng(90)).id).toBe('bid:3');
    expect(baselineStrategy.choose(v, bidMoves(0, 1, 2, 3), stubRng(75)).id).toBe('bid:1');
    expect(baselineStrategy.choose(v, bidMoves(0, 1, 3), stubRng(0)).id).toBe('bid:1');
  });

  it('jitter cut points are 70 and 85', () => {
    const at = (n: number) => baselineStrategy.choose(v, bidMoves(0, 1, 2, 3), stubRng(n)).id;
    expect([69, 70, 84, 85, 99, 0].map(at)).toEqual([
      'bid:2',
      'bid:1',
      'bid:1',
      'bid:3',
      'bid:3',
      'bid:2',
    ]);
  });

  it('the target is clamped to 0..cardsDealt', () => {
    const one = view(hand('2S'), { trump: null });
    expect(baselineStrategy.choose(one, bidMoves(0, 1), stubRng(75)).id).toBe('bid:0');
    const ace = view(hand('AS'), { trump: null });
    expect(baselineStrategy.choose(ace, bidMoves(0, 1), stubRng(90)).id).toBe('bid:1');
  });

  it('VC-1502: a 1-card no-trump hand with A of spades bids 1', () => {
    const one = view(hand('AS'), { trump: null });
    expect(baselineStrategy.choose(one, bidMoves(0, 1), stubRng(0)).id).toBe('bid:1');
  });
});

describe('BR-1501 golden pins', () => {
  it('pins five hands to their baseline-v1 bids (rng 0)', () => {
    const cases: [string[], string | null, number][] = [
      [['AS', 'KS', 'AH'], '5C', 2],
      [['AS'], null, 1],
      [['AH', 'KH', 'AS', 'QD', '2C'], '3H', 3],
      [['2S', '3H', '4D', '5C', '6S'], '9S', 0],
      [['JH', '10H', 'KS', 'QD', 'KC'], '2H', 2],
    ];
    for (const [ids, trump, bid] of cases) {
      const moves = bidMoves(...Array.from({ length: ids.length + 1 }, (_, i) => i));
      expect(baselineStrategy.choose(view(hand(...ids), { trump }), moves, stubRng(0)).id).toBe(
        `bid:${bid}`,
      );
    }
  });

  it('pins five playMode results', () => {
    expect([
      playMode('g-1', 0, 0),
      playMode('g-1', 0, 1),
      playMode('game-a', 5, 2),
      playMode('game-a', 5, 3),
      playMode('bid-5p-000042', 7, 3),
    ]).toEqual(['natural', 'to-bid', 'natural', 'to-bid', 'natural']);
  });

  it('pins fnv1a32 values (shared with the Python tests)', () => {
    const pairs: [string, number][] = [
      ['', 2166136261],
      ['a', 3826002220],
      ['foobar', 3214735720],
      ['g-1|0|0', 47088736],
      ['sim|3|2', 880801663],
      ['bid-5p-000042|20|4', 4247700007],
      ['ñandú|1|1', 3049619283],
    ];
    for (const [text, value] of pairs) expect(fnv1a32(text)).toBe(value);
  });
});

describe('VC-1503 playMode', () => {
  it('is split 49-51 % over 100,000 ids and pure', () => {
    let natural = 0;
    for (let i = 0; i < 100_000; i++)
      if (playMode(`g-${i}`, i % 21, i % 5) === 'natural') natural++;
    expect(natural / 100_000).toBeGreaterThanOrEqual(0.49);
    expect(natural / 100_000).toBeLessThanOrEqual(0.51);
    expect(playMode('g-1', 0, 0)).toBe(playMode('g-1', 0, 0));
    expect(playMode('g-1', 0, 0)).toBe('natural');
  });
});

describe('VC-1504, VC-1505 card play', () => {
  const natural = findMode('natural');
  const toBid = findMode('to-bid');

  it('following, natural: the weakest card that beats the winner', () => {
    const v = view(hand('QH', 'AH'), {
      trump: '2C',
      handIndex: natural,
      trick: [[1, 'KH']],
      bid: 0,
    });
    expect(baselineStrategy.choose(v, playMoves('QH', 'AH'), stubRng(0)).id).toBe('play:AH');
  });

  it('following, to-bid with tricksWon >= bid: the strongest card that does not beat', () => {
    const v = view(hand('QH', 'AH'), {
      trump: '2C',
      handIndex: toBid,
      trick: [[1, 'KH']],
      bid: 1,
      tricksWon: 1,
    });
    expect(baselineStrategy.choose(v, playMoves('QH', 'AH'), stubRng(0)).id).toBe('play:QH');
    const w = view(hand('AH', '2H'), {
      trump: '2C',
      handIndex: toBid,
      trick: [[1, 'KH']],
      bid: 1,
      tricksWon: 1,
    });
    expect(baselineStrategy.choose(w, playMoves('AH', '2H'), stubRng(0)).id).toBe('play:2H');
  });

  it('following with nothing that beats: the weakest legal card; trump beats the led suit', () => {
    const v = view(hand('QH', '3H'), { trump: '2C', handIndex: natural, trick: [[1, 'KH']] });
    expect(baselineStrategy.choose(v, playMoves('QH', '3H'), stubRng(0)).id).toBe('play:3H');
    const t = view(hand('2C', 'AS'), { trump: '5C', handIndex: natural, trick: [[1, 'KH']] });
    expect(baselineStrategy.choose(t, playMoves('AS', '2C'), stubRng(0)).id).toBe('play:2C');
  });

  it('leading: strongest while tricksWon < bid, weakest once it reached the bid', () => {
    const cards = hand('2S', 'KH', 'AD');
    const moves = playMoves('2S', 'KH', 'AD');
    expect(
      baselineStrategy.choose(
        view(cards, { trump: null, handIndex: toBid, bid: 2 }),
        moves,
        stubRng(0),
      ).id,
    ).toBe('play:AD');
    expect(
      baselineStrategy.choose(
        view(cards, { trump: null, handIndex: toBid, bid: 1, tricksWon: 1 }),
        moves,
        stubRng(0),
      ).id,
    ).toBe('play:2S');
    expect(
      baselineStrategy.choose(
        view(cards, { trump: null, handIndex: natural, bid: 0 }),
        moves,
        stubRng(0),
      ).id,
    ).toBe('play:AD');
  });

  it('draws no rng numbers when playing; ties go to the first legal move', () => {
    const rng = stubRng(0);
    const v = view(hand('2S', '2H'), { trump: null, handIndex: natural });
    expect(baselineStrategy.choose(v, playMoves('2H', '2S'), rng).id).toBe('play:2H');
    expect(rng.calls).toBe(0);
  });
});

describe('VC-1558 baseline-v1-tobid', () => {
  const natural = findMode('natural');
  it('plays by the to-bid rule even where playMode is natural', () => {
    const v = view(hand('QH', 'AH'), {
      trump: '2C',
      handIndex: natural,
      trick: [[1, 'KH']],
      bid: 1,
      tricksWon: 1,
    });
    expect(baselineStrategy.choose(v, playMoves('QH', 'AH'), stubRng(0)).id).toBe('play:AH');
    expect(baselineToBidStrategy.choose(v, playMoves('QH', 'AH'), stubRng(0)).id).toBe('play:QH');
  });

  it('bids like baseline-v1 for the same rng stream', () => {
    for (const n of [0, 75, 90]) {
      const v = view(A_HAND, { trump: '5C' });
      expect(baselineToBidStrategy.choose(v, bidMoves(0, 1, 2, 3), stubRng(n)).id).toBe(
        baselineStrategy.choose(v, bidMoves(0, 1, 2, 3), stubRng(n)).id,
      );
    }
  });
});

describe('VC-1553 UnsupportedDeckError', () => {
  const spanish = view([{ suit: 'O', rank: 'R' }, ...hand('AS')], { trump: null });
  const strategies = [baselineStrategy, baselineToBidStrategy];
  it('is thrown, naming the card, for a bid and a play', () => {
    for (const s of strategies) {
      expect(() => s.choose(spanish, bidMoves(0, 1, 2), stubRng(0))).toThrow(UnsupportedDeckError);
      expect(() => s.choose(spanish, bidMoves(0, 1, 2), stubRng(0))).toThrow(/RO/);
      expect(() => s.choose(spanish, playMoves('AS'), stubRng(0))).toThrow(/RO/);
    }
  });
  it('rejects an unknown suit and has the right name', () => {
    const odd = view([{ suit: 'X', rank: 'A' }], { trump: null });
    expect(() => baselineStrategy.choose(odd, bidMoves(0, 1), stubRng(0))).toThrow(/AX/);
    try {
      baselineStrategy.choose(spanish, bidMoves(0, 1, 2), stubRng(0));
    } catch (error) {
      expect((error as Error).name).toBe('UnsupportedDeckError');
    }
  });
});

describe('registry', () => {
  it('registers both strategies', () => {
    expect(getStrategy('baseline-v1')).toBe(baselineStrategy);
    expect(getStrategy('baseline-v1-tobid')).toBe(baselineToBidStrategy);
  });
});

describe('VC-1506 simulated games', () => {
  function play(name: string, players: number, seed: string): void {
    const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
      seat: i,
      playerId: `ai-${i}`,
      name: `AI ${i}`,
      kind: 'ai' as const,
      strategy: name,
    }));
    const start = createGame({ gameId: 'sim', rules: getPreset('argentina-fidepo'), seats, seed });
    const ledger = createLedger();
    ledger.openHand(start.state);
    const result = runAiLoop(start.state, createPlayers(seats), {
      onTransition: (_prev, transition) => {
        ledger.onTransition(transition);
      },
    });
    const problems = checkInvariants(result.state);
    if (problems.length > 0) throw new Error(`${seed}: ${problems.join('; ')}`);
    expect(result.state.phase).toBe('game-over');
  }

  it('1,000 five-player games with five baseline-v1 seats end in game-over', () => {
    for (let i = 0; i < 1000; i++) play('baseline-v1', 5, `baseline-${i}`);
  }, 300_000);

  it('baseline-v1-tobid seats also finish games (3..6 players)', () => {
    for (let players = 3; players <= 6; players++) {
      for (let i = 0; i < 20; i++) play('baseline-v1-tobid', players, `tobid-${players}-${i}`);
    }
  }, 120_000);
});
