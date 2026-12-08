// rollout-v2 seat rule (spec 19 FR-1901, §7.1, BR-1904; VC-1901, VC-1902, VC-1916).
import { describe, expect, it } from 'vitest';
import { cardId, parseCard, type Card } from '@/src/domain/cards';
import { FRENCH_52, buildDeck } from '@/src/domain/decks';
import {
  chooseRolloutV2Card,
  isMaster,
  type RolloutV2Context,
} from '@/src/players/policies/rollout-v2';
import { chooseToBidCard } from '@/src/players/policies/to-bid';

const deck = FRENCH_52;
const deckCards = buildDeck(deck, 5);
const cards = (ids: string[]): Card[] => ids.map((id) => parseCard(id, deck));

function ctx(hand: string[], over: Partial<RolloutV2Context> = {}): RolloutV2Context {
  const h = cards(hand);
  return {
    legal: h,
    hand: h,
    trickPlays: [],
    trumpSuit: 'S',
    deck,
    bid: 2,
    tricksWon: 0,
    playedIds: new Set<string>(),
    deckCards,
    ...over,
  };
}
const lead = (c: RolloutV2Context) => cardId(chooseRolloutV2Card(c));

describe('VC-1901 rollout-v2 leading in win mode', () => {
  it('R2: leads the master AD (diamonds not trump) over KC and a low trump', () => {
    expect(lead(ctx(['AD', 'KC', '2S', '3H', '4H']))).toBe('AD');
  });
  it('R1: the same hand without a master leads the strongest non-trump (KC)', () => {
    expect(lead(ctx(['QD', 'KC', '2S', '3H', '4H']))).toBe('KC');
  });
  it('need >= r leads the strongest legal card (the trump AS), as to-bid-v1', () => {
    expect(lead(ctx(['AS', 'KC', '2S', '3H', '4H'], { bid: 5 }))).toBe('AS');
  });
  it('a hand of only trumps leads the weakest trump', () => {
    expect(lead(ctx(['AS', '5S', '9S', '2S', 'KS']))).toBe('2S');
  });
  it('masters in two suits: leads the master of the 3-card suit', () => {
    // AH (3 hearts) and AD (2 diamonds) are both masters
    expect(lead(ctx(['AD', '3D', 'AH', '3H', '4H', '2S'], { bid: 2 }))).toBe('AH');
  });
  it('4C without a master plus 2D including master AD leads AD', () => {
    expect(lead(ctx(['4C', '2D', 'AD', '2S', '3S'], { trumpSuit: 'S' }))).toBe('AD');
  });
  it('a suit with masters A and K leads the A', () => {
    expect(lead(ctx(['KD', 'AD', '5C', '2S', '3S']))).toBe('AD');
  });
  it('no-trump hand, need < r, no master: strongest legal card', () => {
    expect(lead(ctx(['QD', 'KC', '3H', '4H', '5H'], { trumpSuit: null }))).toBe('KC');
  });
  it('master status uses played cards: KD is master once AD is played', () => {
    const c = ctx(['KD', '5C', '2S', '3H', '4H'], { playedIds: new Set(['AD']) });
    expect(isMaster(parseCard('KD', deck), c.hand, c.playedIds, deckCards, deck)).toBe(true);
    expect(lead(c)).toBe('KD');
  });
  it('suit tie goes to the suit first in deckCards order (H before D)', () => {
    expect(lead(ctx(['AD', '3D', 'AH', '3H', '2S'], { bid: 2 }))).toBe('AH');
  });
});

describe('VC-1902 lose mode and following equal to-bid-v1 (500 seeded states)', () => {
  it('matches chooseToBidCard', () => {
    let s = 12345;
    const next = (n: number) => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s % n;
    };
    let checked = 0;
    while (checked < 500) {
      const pool = [...deckCards];
      const take = () => pool.splice(next(pool.length), 1)[0];
      const hand = Array.from({ length: 1 + next(8) }, take);
      const legal = hand.filter((_, i) => i === 0 || next(2) === 0);
      const trickPlays = Array.from({ length: next(4) }, (_, i) => ({ seat: i + 1, card: take() }));
      const bid = next(6);
      const tricksWon = next(6);
      const trumpSuit = next(4) === 0 ? null : deck.suits[next(4)];
      if (trickPlays.length === 0 && bid - tricksWon > 0) continue;
      const c: RolloutV2Context = {
        ...ctx([]),
        legal,
        hand,
        trickPlays,
        trumpSuit,
        bid,
        tricksWon,
      };
      expect(chooseRolloutV2Card(c)).toBe(
        chooseToBidCard(legal, trickPlays, trumpSuit, deck, bid, tricksWon),
      );
      checked += 1;
    }
  });
});

describe('VC-1916 reads nothing but its context (BR-1904)', () => {
  it('has no field for other seats and is deterministic on deep-equal contexts', () => {
    const a = ctx(['AD', 'KC', '2S', '3H', '4H']);
    const b = ctx(['AD', 'KC', '2S', '3H', '4H']);
    expect(Object.keys(a).sort()).toEqual(
      [
        'bid',
        'deck',
        'deckCards',
        'hand',
        'legal',
        'playedIds',
        'trickPlays',
        'trumpSuit',
        'tricksWon',
      ].sort(),
    );
    expect(a).toEqual(b);
    expect(chooseRolloutV2Card(a)).toEqual(chooseRolloutV2Card(b));
  });
});
