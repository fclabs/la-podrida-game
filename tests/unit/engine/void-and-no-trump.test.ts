// Spec 14 engine behavior: free play when void (`play.mustTrumpWhenVoid: false`) and no-trump max
// hands (`trump.noTrumpOnMaxHand`). VC-1410, 1411, 1412, 1420 to 1426. Rule sets are built from
// LEGACY_PRESETS with overrides while the shipped presets still have their pre-spec values.
import { describe, expect, it } from 'vitest';
import { cardId } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { RuleSet } from '@/src/domain/rules';
import type { GameEvent, GameState } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { legalPlays } from '@/src/engine/play';
import { deriveRng } from '@/src/engine/rng';
import { maxCardsPerPlayer } from '@/src/engine/sequence';
import { trickWinner } from '@/src/engine/trick';
import { tableViewFor } from '@/src/engine/view';
import { LEGACY_PRESETS } from '../support/legacy-presets';
import { cards, makeHand, makeSeats, playGame, trick } from './helpers';

const FIDEPO = LEGACY_PRESETS['argentina-fidepo'];

/** A mutable copy of legacy `argentina-fidepo` with the two spec-14 flags set. */
function synthetic(options: {
  noTrump: boolean;
  freeVoid: boolean;
  newSequence?: boolean;
}): RuleSet {
  const rules = structuredClone(FIDEPO);
  rules.play.mustTrumpWhenVoid = !options.freeVoid;
  if (options.noTrump) rules.trump = { ...rules.trump, noTrumpOnMaxHand: true };
  if (options.newSequence) {
    rules.handSequence = [
      { kind: 'range', from: 1, to: 'max' },
      { kind: 'repeat', cards: 'max', times: 1 },
      { kind: 'range', from: 'max', to: 1 },
    ];
  }
  return rules;
}

function start(rules: RuleSet, players: number, seed = 'void-seed') {
  return createGame({ gameId: 'g', rules, seats: makeSeats(players), seed });
}

const FREE = synthetic({ noTrump: false, freeVoid: true });

describe('VC-1410 free play when void', () => {
  it('returns every card, trumps included, when mustTrumpWhenVoid is false', () => {
    const hand = makeHand({
      hands: [[], cards('2D 9H KC'), [], []],
      currentTrick: { leader: 0, plays: trick(0, '5S', 4) },
      trumpSuit: 'H',
      toAct: 1,
    });
    const legal = legalPlays(hand, 1, FREE, FREE.deck);
    expect(legal.map(cardId)).toEqual(['2D', '9H', 'KC']);
    expect(legal).not.toBe(hand.hands[1]);
  });
});

describe('VC-1411 mustTrumpWhenVoid true keeps the old behavior', () => {
  it.each(['spain-ludoteka', 'mexico-bazas', 'argentina-fidepo'] as const)('%s', (id) => {
    const rules = LEGACY_PRESETS[id];
    const deck = rules.deck;
    const ids = id === 'spain-ludoteka' ? '2O 7E 5C' : '2D 9H KC';
    const led = id === 'spain-ludoteka' ? '5B' : '5S';
    const trump = id === 'spain-ludoteka' ? 'E' : 'H';
    const hand = makeHand({
      hands: [[], cards(ids, deck), [], []],
      currentTrick: { leader: 0, plays: trick(0, led, 4, deck) },
      trumpSuit: trump,
      toAct: 1,
    });
    const expected = id === 'spain-ludoteka' ? ['7E'] : ['9H'];
    expect(legalPlays(hand, 1, rules, deck).map((c) => cardId(c))).toEqual(expected);
  });
});

describe('VC-1412 follow suit does not depend on mustTrumpWhenVoid', () => {
  it.each([true, false])('mustTrumpWhenVoid %s', (flag) => {
    const rules = synthetic({ noTrump: false, freeVoid: !flag });
    const hand = makeHand({
      hands: [[], cards('2S 9H KC'), [], []],
      currentTrick: { leader: 0, plays: trick(0, '5S', 4) },
      trumpSuit: 'H',
      toAct: 1,
    });
    expect(legalPlays(hand, 1, rules, rules.deck).map(cardId)).toEqual(['2S']);
  });
});

const NO_TRUMP_RULES = synthetic({ noTrump: true, freeVoid: true, newSequence: true });

/** Indexes (into `game.states`) of the first state of each hand. */
function handStarts(states: GameState[]): number[] {
  const out: number[] = [];
  states.forEach((s, i) => {
    if (s.hand !== null && (i === 0 || states[i - 1].handIndex !== s.handIndex)) out.push(i);
  });
  return out;
}

describe.each([3, 4, 5, 6])('VC-1420, VC-1421 deal with noTrumpOnMaxHand, N = %i', (players) => {
  const game = playGame(start(NO_TRUMP_RULES, players), undefined, 5000);
  const max = maxCardsPerPlayer(NO_TRUMP_RULES.deck, players);
  const starts = handStarts(game.states);
  const dealtEvents = game.events.filter(
    (e): e is Extract<GameEvent, { type: 'hand-dealt' }> => e.type === 'hand-dealt',
  );

  it('has exactly three max hands in the plan', () => {
    expect(game.states[0].handPlan.filter((n) => n === max)).toHaveLength(3);
  });

  it('max hands have no trump anywhere (VC-1420)', () => {
    game.states[0].handPlan.forEach((cpp, h) => {
      if (cpp !== max) return;
      const hand = game.states[starts[h]].hand!;
      expect(hand.trumpCard).toBeNull();
      expect(hand.trumpSuit).toBeNull();
      expect(hand.trumpCardInDealerHand).toBe(false);
      expect(dealtEvents[h].trumpCard).toBeNull();
      expect(dealtEvents[h].trumpCardInDealerHand).toBe(false);
    });
  });

  it('other hands deal the next stock card as trump (VC-1421)', () => {
    game.states[0].handPlan.forEach((cpp, h) => {
      if (cpp === max) return;
      const hand = game.states[starts[h]].hand!;
      const rng = deriveRng('void-seed', 'deal', h);
      if (h === 0) rng.int(0, players - 1);
      const shuffled = rng.shuffle(buildDeck(NO_TRUMP_RULES.deck, players));
      expect(hand.trumpCard).toEqual(shuffled[players * cpp]);
      expect(hand.trumpSuit).toBe(hand.trumpCard!.suit);
      expect(hand.trumpCardInDealerHand).toBe(false);
      expect(dealtEvents[h].trumpCard).toEqual(hand.trumpCard);
    });
  });

  it('the legacy hand plan also has max hands that lose the trump (hand 0)', () => {
    const rules = synthetic({ noTrump: true, freeVoid: true });
    const hand = start(rules, players).state.hand!;
    expect(hand.cardsPerPlayer).toBe(max);
    expect(hand.trumpCard).toBeNull();
    expect(hand.trumpSuit).toBeNull();
  });
});

describe('VC-1422 the deal does not depend on the flag', () => {
  it.each([3, 4])('N = %i, same seed, max hand', (players) => {
    const withFlag = start(synthetic({ noTrump: true, freeVoid: false }), players, 's-1');
    const without = start(synthetic({ noTrump: false, freeVoid: false }), players, 's-1');
    const a = withFlag.state.hand!;
    const b = without.state.hand!;
    expect(a.cardsPerPlayer).toBe(maxCardsPerPlayer(FIDEPO.deck, players));
    expect(a.dealer).toBe(b.dealer);
    expect(a.hands).toEqual(b.hands);
    expect(a.trumpCard).toBeNull();
    expect(b.trumpCard).not.toBeNull();
  });
});

describe('VC-1423 no-trump hand legal plays', () => {
  const noTrumpHand = (held: string, table: string) =>
    makeHand({
      hands: [[], cards(held), [], []],
      currentTrick: { leader: 0, plays: trick(0, table, 4) },
      trumpCard: null,
      trumpSuit: null,
      toAct: 1,
    });

  it.each([true, false])('follows suit with mustBeatLedSuit false (mustTrumpWhenVoid %s)', (v) => {
    const rules = synthetic({ noTrump: true, freeVoid: !v });
    rules.play.mustBeatLedSuit = false;
    expect(legalPlays(noTrumpHand('AS 3S 7D', '5S'), 1, rules, rules.deck).map(cardId)).toEqual([
      'AS',
      '3S',
    ]);
  });

  it.each([true, false])('must beat the led suit when required (mustTrumpWhenVoid %s)', (v) => {
    const rules = synthetic({ noTrump: true, freeVoid: !v });
    rules.play.mustBeatLedSuit = true;
    expect(legalPlays(noTrumpHand('AS 3S 7D', 'KS'), 1, rules, rules.deck).map(cardId)).toEqual([
      'AS',
    ]);
  });

  it.each([true, false])('void seat plays any card (mustTrumpWhenVoid %s)', (v) => {
    const rules = synthetic({ noTrump: true, freeVoid: !v });
    expect(legalPlays(noTrumpHand('7D 2H', '5S'), 1, rules, rules.deck).map(cardId)).toEqual([
      '7D',
      '2H',
    ]);
  });
});

describe('VC-1424 trickWinner with no trump', () => {
  it('highest led-suit card wins', () => {
    expect(trickWinner(trick(0, '5S KH 9S', 3), null, FIDEPO.deck)).toBe(2);
  });
  it('off-suit cards never win', () => {
    expect(trickWinner(trick(0, '5S KH 2D', 3), null, FIDEPO.deck)).toBe(0);
  });
});

describe('VC-1425 completed no-trump hand', () => {
  it('hand-completed event and completedHands entry carry trumpSuit null', () => {
    const rules = synthetic({ noTrump: true, freeVoid: true });
    const game = playGame(start(rules, 3), undefined, 5000);
    const max = maxCardsPerPlayer(rules.deck, 3);
    const completed = game.events.filter(
      (e): e is Extract<GameEvent, { type: 'hand-completed' }> => e.type === 'hand-completed',
    );
    expect(completed[0].result.cardsPerPlayer).toBe(max);
    expect(completed[0].result.trumpSuit).toBeNull();
    expect(game.final.completedHands[0].trumpSuit).toBeNull();
    // Non-max hands in the same game keep their trump suit.
    const other = game.final.completedHands.find((r) => r.cardsPerPlayer !== max)!;
    expect(other.trumpSuit).not.toBeNull();
  });
});

describe.each([3, 4])('VC-1426 views of a no-trump hand, N = %i', (players) => {
  const rules = synthetic({ noTrump: true, freeVoid: true });
  const game = playGame(start(rules, players), undefined, 5000);
  const deckIds = buildDeck(rules.deck, players).map(cardId);
  const dealtState = game.states[0]; // hand 0 is a max hand in the legacy plan
  const dealtIds = new Set(dealtState.hand!.hands.flat().map(cardId));
  const stock = deckIds.filter((id) => !dealtIds.has(id));

  it('exposes no trump and no stock card to any viewer', () => {
    expect(stock).toHaveLength(players === 3 ? 1 : 0);
    const handEnd = game.states.findIndex((s) => s.handIndex === 1);
    for (let i = 0; i < handEnd; i++) {
      const state = game.states[i];
      if (state.hand === null) continue;
      for (const viewer of ['spectator' as const, ...state.seats.map((s) => s.seat)]) {
        const view = tableViewFor(state, viewer);
        expect(view.trumpCard).toBeNull();
        expect(view.trumpCardInDealerHand).toBe(false);
        const json = JSON.stringify(view);
        for (const id of stock) {
          const c = cards(id)[0];
          expect(json).not.toContain(JSON.stringify(c));
        }
      }
    }
  });
});
