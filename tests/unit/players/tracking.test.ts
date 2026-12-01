// Card tracker and sampler (spec 17 FR-1720..1724; VC-1720..VC-1724).
import { describe, expect, it } from 'vitest';
import { cardId, parseCard, type Card } from '@/src/domain/cards';
import { FRENCH_52 } from '@/src/domain/decks';
import type { PlayerView, TrickPlay } from '@/src/domain/types';
import { deriveRng } from '@/src/engine/rng';
import { track } from '@/src/players/tracking';
import { makeStubKnowledge } from '../support/play-knowledge';
import { recordMidHandViews } from '../support/recorded-views';

const c = (id: string): Card => parseCard(id, FRENCH_52);
const play = (seat: number, id: string): TrickPlay => ({ seat, card: c(id) });
const ids = (cards: readonly Card[]): string[] => cards.map(cardId);

/** A minimal 4-player view for seat 0 (only the fields the tracker reads are meaningful). */
function makeView(overrides: Partial<PlayerView> = {}): PlayerView {
  return {
    gameId: 'g',
    version: 1,
    phase: 'playing',
    you: 0,
    seats: [0, 1, 2, 3].map((seat) => ({
      seat,
      name: `P${seat}`,
      kind: 'ai' as const,
      cardCount: 3,
      bid: 1,
      tricksWon: 0,
    })),
    handIndex: 0,
    handPlan: [5],
    dealer: 3,
    toAct: 0,
    trumpCard: null,
    trumpCardInDealerHand: false,
    yourHand: [c('AS'), c('KH'), c('2D')],
    currentTrick: [],
    lastTrick: null,
    ...overrides,
  } as PlayerView;
}

describe('VC-1720 unseen cards', () => {
  it('4 players: 52 - 2 held - 4 played - 2 on the table - 1 trump card = 43', () => {
    const view = makeView({
      seats: [2, 3, 3, 2].map((cardCount, seat) => ({
        seat,
        name: `P${seat}`,
        kind: 'ai' as const,
        cardCount,
        bid: 1,
        tricksWon: 0,
      })),
      yourHand: [c('AS'), c('KH')],
      currentTrick: [play(1, '5D'), play(2, '9D')],
      trumpCard: c('7C'),
      trumpCardInDealerHand: false,
    });
    const played = ['2H', '3H', '4H', '5H'];
    const knowledge = makeStubKnowledge({
      trumpSuit: 'C',
      playedTricks: [{ winner: 1, plays: played.map((id, i) => play(i, id)) }],
    });
    const t = track(view, knowledge);
    expect(t.unseen).toHaveLength(43);
    const gone = ['AS', 'KH', ...played, '5D', '9D', '7C'];
    for (const id of gone) expect(ids(t.unseen)).not.toContain(id);
    expect(new Set(ids(t.unseen)).size).toBe(43);
    // FR-1722
    expect([...t.hidden.entries()]).toEqual([
      [1, 3],
      [2, 3],
      [3, 2],
    ]);
    expect(t.stock).toBe(43 - 8);
    for (const [, k] of t.known) expect(k).toEqual([]);
  });

  it('throws a clear error without history', () => {
    expect(() => track(makeView(), makeStubKnowledge({ playedTricks: null }))).toThrow(
      /playedTricks is null/,
    );
  });
});

describe('VC-1721 voids and trump voids', () => {
  const rulesOn = {
    mustFollowSuit: true,
    mustTrumpWhenVoid: true,
    mustOvertrump: false,
    whenCannotOvertrump: 'any-card' as const,
  };

  it('a seat that plays another suit is void in the led suit; a follower is not', () => {
    const view = makeView({ currentTrick: [play(1, '4S'), play(2, '3H'), play(3, '9S')] });
    const t = track(view, makeStubKnowledge());
    expect(t.voids.get(2)?.has('S')).toBe(true);
    expect(t.voids.get(3)?.has('S')).toBe(false);
    expect(t.voids.get(1)?.size).toBe(0);
    expect(t.noTrump.size).toBe(0);
  });

  it('voids also come from playedTricks', () => {
    const knowledge = makeStubKnowledge({
      playedTricks: [
        { winner: 1, plays: [play(1, '4S'), play(2, '3H'), play(3, '9S'), play(0, '2S')] },
      ],
    });
    expect(track(makeView(), knowledge).voids.get(2)?.has('S')).toBe(true);
  });

  it('mustTrumpWhenVoid: a non-trump discard marks noTrump; off, it does not', () => {
    const view = makeView({ currentTrick: [play(1, '4S'), play(2, '3H')] });
    const on = makeStubKnowledge({ trumpSuit: 'C', rules: rulesOn });
    expect(track(view, on).noTrump.has(2)).toBe(true);
    const off = makeStubKnowledge({
      trumpSuit: 'C',
      rules: { ...rulesOn, mustTrumpWhenVoid: false },
    });
    expect(track(view, off).noTrump.has(2)).toBe(false);
  });

  it('playing a trump on a void is not a noTrump signal', () => {
    const view = makeView({ currentTrick: [play(1, '4S'), play(2, '3C')] });
    const t = track(view, makeStubKnowledge({ trumpSuit: 'C', rules: rulesOn }));
    expect(t.voids.get(2)?.has('S')).toBe(true);
    expect(t.noTrump.has(2)).toBe(false);
  });

  it('any-card exception: trump already on the table, mustOvertrump, whenCannotOvertrump any-card', () => {
    const view = makeView({ currentTrick: [play(1, '4S'), play(2, '9C'), play(3, '3H')] });
    const exception = makeStubKnowledge({
      trumpSuit: 'C',
      rules: { ...rulesOn, mustOvertrump: true, whenCannotOvertrump: 'any-card' },
    });
    expect(track(view, exception).noTrump.has(3)).toBe(false);
    // Without the exception (any-trump) the discard still proves no trump.
    const strict = makeStubKnowledge({
      trumpSuit: 'C',
      rules: { ...rulesOn, mustOvertrump: true, whenCannotOvertrump: 'any-trump' },
    });
    expect(track(view, strict).noTrump.has(3)).toBe(true);
    // The first seat to discard (no trump on the table yet) is marked even with the exception on.
    const first = makeView({ currentTrick: [play(1, '4S'), play(2, '3H')] });
    expect(track(first, exception).noTrump.has(2)).toBe(true);
  });
});

describe('VC-1722 the dealer known trump card', () => {
  const dealerView = (over: Partial<PlayerView> = {}): PlayerView =>
    makeView({
      dealer: 3,
      trumpCard: c('7C'),
      trumpCardInDealerHand: true,
      currentTrick: [],
      ...over,
    });

  it('known[dealer] is the trump card, kept out of unseen; dealer hidden is cardCount - 1', () => {
    const t = track(dealerView(), makeStubKnowledge({ trumpSuit: 'C' }));
    expect(ids(t.known.get(3) as Card[])).toEqual(['7C']);
    expect(ids(t.unseen)).not.toContain('7C');
    expect(t.hidden.get(3)).toBe(2);
    expect(t.hidden.get(1)).toBe(3);
    expect(t.known.get(1)).toEqual([]);
  });

  it('empty when the deciding seat is the dealer', () => {
    const t = track(dealerView({ dealer: 0 }), makeStubKnowledge({ trumpSuit: 'C' }));
    for (const [, k] of t.known) expect(k).toEqual([]);
    expect(t.hidden.get(3)).toBe(3);
  });

  it('empty when the trump card was already played', () => {
    const knowledge = makeStubKnowledge({
      trumpSuit: 'C',
      playedTricks: [
        { winner: 3, plays: [play(1, '2H'), play(2, '3H'), play(3, '7C'), play(0, '4H')] },
      ],
    });
    const t = track(dealerView(), knowledge);
    for (const [, k] of t.known) expect(k).toEqual([]);
    expect(t.hidden.get(3)).toBe(3);
  });
});

/** Checks every FR-1723 property of `deal` against the tracker `t`. */
function expectConsistent(
  t: ReturnType<typeof track>,
  deal: ReturnType<ReturnType<typeof track>['sample']>,
  trumpSuit: string | null,
) {
  const used = new Map<string, number>();
  for (const card of deal.stock) used.set(cardId(card), (used.get(cardId(card)) ?? 0) + 1);
  expect(deal.stock).toHaveLength(t.stock);
  for (const [seat, hand] of deal.hands) {
    const known = t.known.get(seat) as Card[];
    expect(hand).toHaveLength(known.length + (t.hidden.get(seat) as number));
    expect(ids(hand.slice(0, known.length))).toEqual(ids(known));
    for (const card of hand.slice(known.length))
      used.set(cardId(card), (used.get(cardId(card)) ?? 0) + 1);
    if (!deal.relaxed) {
      for (const card of hand) {
        expect(t.voids.get(seat)?.has(card.suit)).toBe(false);
        if (t.noTrump.has(seat)) expect(card.suit).not.toBe(trumpSuit);
      }
    }
  }
  expect(used.size).toBe(t.unseen.length);
  for (const card of t.unseen) expect(used.get(cardId(card))).toBe(1);
}

describe('VC-1723 sampler consistency', () => {
  it('10,000 samples from 200 recorded mid-hand views: consistent, relaxed <= 0.1 %', () => {
    const views = recordMidHandViews(200);
    expect(views.length).toBe(200);
    let relaxed = 0;
    let withVoids = 0;
    let total = 0;
    views.forEach(({ view, knowledge }, i) => {
      const t = track(view, knowledge);
      if ([...t.voids.values()].some((v) => v.size > 0)) withVoids += 1;
      const rng = deriveRng('vc-1723', i);
      for (let s = 0; s < 50; s += 1) {
        const deal = t.sample(rng);
        total += 1;
        if (deal.relaxed) relaxed += 1;
        expectConsistent(t, deal, knowledge.trumpSuit);
      }
    });
    expect(total).toBe(10_000);
    expect(withVoids).toBeGreaterThan(20);
    const rate = relaxed / total;
    expect(rate).toBeLessThanOrEqual(0.001);
  }, 60_000);

  it('an impossible exact deal falls back to relaxed with hidden counts intact', () => {
    // Every other seat is void in every suit, so no exact deal exists.
    const void4 = new Set(['S', 'H', 'D', 'C']);
    const knowledge = makeStubKnowledge({
      playedTricks: [
        {
          winner: 1,
          plays: [play(1, '2S'), play(2, '3H'), play(3, '4D'), play(0, '5S')],
        },
      ],
    });
    const view = makeView({
      seats: [3, 5, 5, 5].map((cardCount, seat) => ({
        seat,
        name: `P${seat}`,
        kind: 'ai' as const,
        cardCount,
        bid: 1,
        tricksWon: 0,
      })),
    });
    const t = track(view, knowledge);
    // Force the constraint: every other seat void in every suit.
    for (const seat of [1, 2, 3]) for (const s of void4) t.voids.get(seat)?.add(s);
    const deal = t.sample(deriveRng('impossible', 1));
    expect(deal.relaxed).toBe(true);
    for (const seat of [1, 2, 3]) expect(deal.hands.get(seat)).toHaveLength(5);
    expect(deal.stock).toHaveLength(t.stock);
  });
});

describe('VC-1724 determinism', () => {
  const views = recordMidHandViews(5, 'det');
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
  const ser = (d: ReturnType<ReturnType<typeof track>['sample']>) => ({
    hands: [...d.hands.entries()].map(([s, h]) => [s, ids(h)]),
    stock: ids(d.stock),
    relaxed: d.relaxed,
  });

  it('equal rng state gives identical deals', () => {
    for (const { view, knowledge } of views) {
      const t = track(view, knowledge);
      expect(ser(t.sample(deriveRng('d', 1)))).toEqual(ser(t.sample(deriveRng('d', 1))));
    }
  });

  it('a different rng state differs in at least one of 100 trials', () => {
    const { view, knowledge } = views[0];
    const t = track(view, knowledge);
    let differing = 0;
    for (let i = 0; i < 100; i += 1) {
      if (!same(ser(t.sample(deriveRng('a', i))), ser(t.sample(deriveRng('b', i))))) differing += 1;
    }
    expect(differing).toBeGreaterThan(0);
  });
});
