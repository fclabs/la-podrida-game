// Spec 20 VC-2004 (TypeScript half), VC-2005 and VC-2024 (second half): the play features by hand.
import { describe, expect, expectTypeOf, it } from 'vitest';
import { cardId, parseCard } from '@/src/domain/cards';
import { FRENCH_52, buildDeck } from '@/src/domain/decks';
import type { PlayerView, PlayKnowledge } from '@/src/domain/types';
import {
  PLAY_CANDIDATE_FEATURE_NAMES,
  PLAY_FEATURES_VERSION,
  PLAY_FEATURE_NAMES,
  PLAY_HAND_FEATURE_NAMES,
  PLAY_STATE_FEATURE_NAMES,
  playCandidateFeatures,
  playFeatures,
  playInputFromView,
  playStateFeatures,
  type PlayInput,
} from '@/src/players/features/play-features';
import { cardStrength } from '@/src/players/policies/to-bid';
import { UnsupportedDeckError } from '@/src/players/strategies/baseline';
import { track } from '@/src/players/tracking';

function make(over: Partial<PlayInput>): PlayInput {
  return {
    n_players: 4,
    cards_dealt: 3,
    dealer: 3,
    seat: 0,
    trump_suit: 'H',
    your_hand: ['AS', '5S', 'KH'],
    bids_so_far: [1, 1, 0, 1],
    tricks_won_so_far: [0, 0, 0, 0],
    current_trick: [],
    cards_played_this_hand: [],
    trick_number: 0,
    legal_cards: ['AS', '5S', 'KH'],
    ...over,
  };
}

function named(input: PlayInput, card: string): Record<string, number> {
  const values = playFeatures(input, card);
  return Object.fromEntries(PLAY_FEATURE_NAMES.map((name, i) => [name, values[i]]));
}

// Position A: trump hearts, 4 players, seat 0 leads the first trick.
const LEAD = make({});
const LEAD_STATE = [4, 3, 0, 3, 0, 1, 3, 1, 0, 1, 2, 0, 0];

// Position B: no trump, 4 players, one trick done (seat 2 won it with KS after seat 1 showed a void
// in spades); seat 2 led 7S, seat 3 played 9S, seat 0 (us) holds 8S and 10S and seat 1 plays last.
const FOLLOW = make({
  trump_suit: null,
  your_hand: ['8S', '10S'],
  bids_so_far: [1, 1, 0, 1],
  tricks_won_so_far: [0, 0, 1, 0],
  current_trick: [
    { seat: 2, card: '7S' },
    { seat: 3, card: '9S' },
  ],
  cards_played_this_hand: ['5S', '3D', 'KS', '2S', '7S', '9S'],
  trick_number: 1,
  legal_cards: ['8S', '10S'],
});

// Position C: trump hearts, seat 2 is void in the led suit (diamonds) and holds a trump.
const VOID = make({
  seat: 2,
  your_hand: ['QC', '4H'],
  bids_so_far: [1, 1, 1, 0],
  tricks_won_so_far: [0, 1, 0, 0],
  current_trick: [{ seat: 1, card: '7D' }],
  cards_played_this_hand: ['5S', '3H', '2S', '4S', '7D'],
  trick_number: 1,
  legal_cards: ['QC', '4H'],
});

// Position D: six players, no trump, lead of a two-card hand with two aces.
const SIX = make({
  n_players: 6,
  cards_dealt: 2,
  dealer: 5,
  seat: 0,
  trump_suit: null,
  your_hand: ['AS', 'AH'],
  bids_so_far: [1, 0, 0, 1, 0, 0],
  tricks_won_so_far: [0, 0, 0, 0, 0, 0],
  legal_cards: ['AS', 'AH'],
});

describe('constants', () => {
  it('has version 1 and 29 distinct names grouped State, Hand, Candidate', () => {
    expect(PLAY_FEATURES_VERSION).toBe(1);
    expect(PLAY_FEATURE_NAMES).toHaveLength(29);
    expect(new Set(PLAY_FEATURE_NAMES).size).toBe(29);
    expect(PLAY_FEATURE_NAMES.slice(0, 13)).toEqual([...PLAY_STATE_FEATURE_NAMES]);
    expect(PLAY_FEATURE_NAMES.slice(13, 17)).toEqual([...PLAY_HAND_FEATURE_NAMES]);
    expect(PLAY_FEATURE_NAMES.slice(17)).toEqual([...PLAY_CANDIDATE_FEATURE_NAMES]);
    expect(PLAY_STATE_FEATURE_NAMES).toEqual([
      'n_players',
      'cards_dealt',
      'trick_number',
      'tricks_left',
      'position_in_trick',
      'is_leader',
      'seats_after',
      'bid',
      'tricks_won',
      'need',
      'others_need_sum',
      'others_over_count',
      'no_trump',
    ]);
    expect(PLAY_HAND_FEATURE_NAMES).toEqual([
      'cards_in_hand',
      'trumps_in_hand',
      'led_suit_in_hand',
      'masters_in_hand',
    ]);
    expect(PLAY_CANDIDATE_FEATURE_NAMES).toEqual([
      'rank_value',
      'is_trump',
      'is_led_suit',
      'is_off_suit',
      'beats_winner',
      'is_master',
      'unseen_higher_in_suit',
      'unseen_trumps',
      'is_lowest_legal',
      'is_highest_legal',
      'n_legal',
      'known_voids_after',
    ]);
  });
});

describe('VC-2004 lead', () => {
  it('computes the vector of each candidate of a lead (trump hearts, 4 players)', () => {
    expect(playStateFeatures(LEAD)).toEqual(LEAD_STATE);
    // Hand [3 cards, 1 trump, led-suit count of the candidate's suit, 0 masters]; unseen = 49 cards.
    expect(playFeatures(LEAD, 'AS')).toEqual([
      ...LEAD_STATE,
      3,
      1,
      2,
      0,
      14,
      0,
      1,
      0,
      1,
      0,
      0,
      12,
      0,
      0,
      3,
      0,
    ]);
    expect(playFeatures(LEAD, 'KH')).toEqual([
      ...LEAD_STATE,
      3,
      1,
      1,
      0,
      13,
      1,
      1,
      0,
      1,
      0,
      1,
      12,
      0,
      1,
      3,
      0,
    ]);
    expect(playFeatures(LEAD, '5S')).toEqual([
      ...LEAD_STATE,
      3,
      1,
      2,
      0,
      5,
      0,
      1,
      0,
      1,
      0,
      8,
      12,
      1,
      0,
      3,
      0,
    ]);
  });

  it('state features are the same for every candidate and a prefix of the full vector', () => {
    for (const card of LEAD.legal_cards) {
      expect(playFeatures(LEAD, card).slice(0, 13)).toEqual(LEAD_STATE);
      expect(playCandidateFeatures(LEAD, card)).toHaveLength(16);
    }
  });
});

describe('VC-2004 follow', () => {
  it('computes a follower with a known void after it (no trump, 4 players)', () => {
    const state = [4, 3, 1, 2, 2, 0, 1, 1, 0, 1, 2, 1, 1];
    expect(playStateFeatures(FOLLOW)).toEqual(state);
    // 44 unseen cards; unseen spades are A, Q, J, 6, 4, 3; seat 1 played 3D on the led spade.
    expect(playFeatures(FOLLOW, '8S')).toEqual([
      ...state,
      2,
      0,
      2,
      0,
      8,
      0,
      1,
      0,
      0,
      0,
      3,
      0,
      1,
      0,
      2,
      1,
    ]);
    expect(playFeatures(FOLLOW, '10S')).toEqual([
      ...state,
      2,
      0,
      2,
      0,
      10,
      0,
      1,
      0,
      1,
      0,
      3,
      0,
      0,
      1,
      2,
      1,
    ]);
  });

  it('agrees with the tracker on the known voids', () => {
    const cards = (ids: string[]) => ids.map((id) => parseCard(id, FRENCH_52));
    const plays = (xs: { seat: number; card: string }[]) =>
      xs.map((p) => ({ seat: p.seat, card: parseCard(p.card, FRENCH_52) }));
    const view = {
      you: 0,
      seats: [2, 3, 2, 1].map((cardCount, seat) => ({ seat, cardCount })),
      dealer: 3,
      trumpCard: null,
      trumpCardInDealerHand: false,
      yourHand: cards(['8S', '10S']),
      currentTrick: plays(FOLLOW.current_trick as { seat: number; card: string }[]),
    } as unknown as PlayerView;
    const knowledge = {
      playedTricks: [
        {
          winner: 2,
          plays: plays([
            { seat: 0, card: '5S' },
            { seat: 1, card: '3D' },
            { seat: 2, card: 'KS' },
            { seat: 3, card: '2S' },
          ]),
        },
      ],
      deck: FRENCH_52,
      trumpSuit: null,
      rules: {
        mustFollowSuit: true,
        mustTrumpWhenVoid: false,
        mustOvertrump: false,
        whenCannotOvertrump: 'any-trump',
      },
    } as unknown as PlayKnowledge;
    const tracker = track(view, knowledge);
    expect([...(tracker.voids.get(1) ?? [])]).toEqual(['S']);
    expect(tracker.unseen).toHaveLength(44);
    expect(tracker.unseen.map(cardId)).not.toContain('8S');
  });
});

describe('VC-2004 void follower', () => {
  it('computes seat 2 void in the led suit holding a trump (trump hearts)', () => {
    const state = [4, 3, 1, 2, 1, 0, 2, 1, 0, 1, 1, 0, 0];
    expect(playStateFeatures(VOID)).toEqual(state);
    // 45 unseen cards, 11 of them hearts (only 3H is played and 4H is ours).
    expect(playFeatures(VOID, 'QC')).toEqual([
      ...state,
      2,
      1,
      0,
      0,
      12,
      0,
      0,
      1,
      0,
      0,
      2,
      11,
      1,
      0,
      2,
      0,
    ]);
    expect(playFeatures(VOID, '4H')).toEqual([
      ...state,
      2,
      1,
      0,
      0,
      4,
      1,
      0,
      0,
      1,
      0,
      10,
      11,
      0,
      1,
      2,
      0,
    ]);
  });
});

describe('VC-2004 no-trump and 6-player states', () => {
  it('computes a 6-player no-trump lead with two master aces', () => {
    const state = [6, 2, 0, 2, 0, 1, 5, 1, 0, 1, 1, 0, 1];
    expect(playStateFeatures(SIX)).toEqual(state);
    // 50 unseen cards; no trump: unseen_trumps 0, is_trump 0, both aces are masters.
    expect(playFeatures(SIX, 'AS')).toEqual([
      ...state,
      2,
      0,
      1,
      2,
      14,
      0,
      1,
      0,
      1,
      1,
      0,
      0,
      1,
      1,
      2,
      0,
    ]);
    expect(playFeatures(SIX, 'AH')).toEqual([
      ...state,
      2,
      0,
      1,
      2,
      14,
      0,
      1,
      0,
      1,
      1,
      0,
      0,
      1,
      1,
      2,
      0,
    ]);
  });

  it('flags no_trump only without a trump suit', () => {
    expect(playStateFeatures(SIX)[12]).toBe(1);
    expect(playStateFeatures(LEAD)[12]).toBe(0);
    expect(named(make({ trump_suit: null }), 'KH').unseen_trumps).toBe(0);
  });

  it('takes the 52-card deck for every player count', () => {
    expect(buildDeck(FRENCH_52, 6)).toHaveLength(52);
    // 52 - 2 in hand - 0 played; spades above the 5 are K..6 (A is ours): 8 for 5S in a lead.
    expect(named(SIX, 'AS').unseen_higher_in_suit).toBe(0);
  });
});

describe('master cards (spec 20 §7.1)', () => {
  // Three players, seat 1 follows a lead of 4S after the first trick AS, 2S, 3S.
  const base = make({
    n_players: 3,
    cards_dealt: 3,
    dealer: 2,
    seat: 1,
    trump_suit: null,
    your_hand: ['KS', '5D'],
    bids_so_far: [1, 1, 1],
    tricks_won_so_far: [1, 0, 0],
    current_trick: [{ seat: 0, card: '4S' }],
    cards_played_this_hand: ['AS', '2S', '3S', '4S'],
    trick_number: 1,
    legal_cards: ['KS'],
  });

  it('is master once every higher card of the led suit is played (no trump)', () => {
    const f = named(base, 'KS');
    expect(f.is_master).toBe(1);
    expect(f.unseen_higher_in_suit).toBe(0);
    expect(f.masters_in_hand).toBe(1); // 5D is not master: unseen spades outrank it
    expect(f.beats_winner).toBe(1);
  });

  it('is not master while a trump is unseen', () => {
    const f = named({ ...base, trump_suit: 'H' }, 'KS');
    expect(f.is_master).toBe(0);
    expect(f.masters_in_hand).toBe(0);
    expect(f.unseen_trumps).toBe(13);
  });

  it('a trump is master when every higher trump is played or held', () => {
    const input = make({
      n_players: 3,
      cards_dealt: 3,
      dealer: 2,
      seat: 1,
      trump_suit: 'H',
      your_hand: ['KH', 'QH'],
      bids_so_far: [1, 1, 1],
      tricks_won_so_far: [1, 0, 0],
      current_trick: [{ seat: 0, card: '4S' }],
      cards_played_this_hand: ['AH', '2S', '3S', '4S'],
      trick_number: 1,
      legal_cards: ['KH', 'QH'],
    });
    expect(named(input, 'KH').is_master).toBe(1);
    expect(named(input, 'QH').is_master).toBe(1); // the only higher trumps are ours or played
    const open = { ...input, cards_played_this_hand: ['2H', '2S', '3S', '4S'] };
    expect(named(open, 'KH').is_master).toBe(0); // the unseen ace of hearts beats it
  });

  it('a lead card is master against its own suit only when no unseen trump exists', () => {
    const lead = make({ trump_suit: null, your_hand: ['AS', 'KD'], legal_cards: ['AS', 'KD'] });
    expect(named(lead, 'AS').is_master).toBe(1);
    expect(named(lead, 'KD').is_master).toBe(0); // the unseen ace of diamonds beats it
    expect(named(lead, 'AS').masters_in_hand).toBe(1);
  });

  it('matches the spec 15 strength order of to-bid', () => {
    for (const card of buildDeck(FRENCH_52, 4)) {
      for (const [trump, led] of [
        ['H', 'S'],
        [null, 'D'],
        ['C', null],
      ] as const) {
        const tier = card.suit === trump ? 2 : card.suit === led ? 1 : 0;
        const rank = cardStrength(card, trump, led, FRENCH_52) - tier * 100;
        expect(rank).toBeGreaterThanOrEqual(0);
        expect(rank).toBeLessThan(13);
      }
    }
  });
});

describe('unseen counts', () => {
  it('counts unseen higher cards of the suit and unseen trumps from hand and played cards', () => {
    // Trump hearts: our hand holds AH, 2H; played: KH, 3H. Unseen hearts: 13 - 4 = 9.
    const input = make({
      your_hand: ['AH', '2H', '9S'],
      cards_played_this_hand: ['KH', '3H', '4D', '5D'],
      current_trick: [],
      trick_number: 1,
      legal_cards: ['AH', '2H', '9S'],
    });
    const f = named(input, '2H');
    expect(f.unseen_trumps).toBe(9);
    expect(f.unseen_higher_in_suit).toBe(9); // Q,J,10,9,8,7,6,5,4 all above the 2
    expect(named(input, 'AH').unseen_higher_in_suit).toBe(0);
  });

  it('rejects an inconsistent played-card count and a candidate that is not legal', () => {
    expect(() => playFeatures(make({ cards_played_this_hand: ['2S'] }), 'AS')).toThrow(
      /trick_number/,
    );
    expect(() => playFeatures(LEAD, '2C')).toThrow(/not among the legal cards/);
  });

  it('throws UnsupportedDeckError off french-52', () => {
    const spanish = make({ your_hand: ['AO', '3O', 'RO'], legal_cards: ['AO', '3O', 'RO'] });
    expect(() => playFeatures(spanish, 'AO')).toThrow(UnsupportedDeckError);
  });
});

describe('VC-2005 / VC-2024: public information only', () => {
  it('gives identical vectors when only hidden cards (other hands, stock) differ', () => {
    const base = playFeatures(FOLLOW, '8S');
    const withA = { ...FOLLOW, hidden_hands: [['AD'], ['2C']], hidden_stock_left: ['AC'] };
    const withB = { ...FOLLOW, hidden_hands: [['KD'], ['3C']], hidden_stock_left: [] };
    expect(playFeatures(withA, '8S')).toEqual(base);
    expect(playFeatures(withB, '8S')).toEqual(base);
    expect(playFeatures(withA, '10S')).toEqual(playFeatures(FOLLOW, '10S'));
  });

  it('has no parameter or input field that can carry another seat hand', () => {
    expectTypeOf(playFeatures).parameters.toEqualTypeOf<[PlayInput, string]>();
    expectTypeOf(playCandidateFeatures).parameters.toEqualTypeOf<[PlayInput, string]>();
    expectTypeOf(playStateFeatures).parameters.toEqualTypeOf<[PlayInput]>();
    expect(playFeatures.length).toBe(2);
    expectTypeOf<keyof PlayInput>().toEqualTypeOf<
      | 'n_players'
      | 'cards_dealt'
      | 'dealer'
      | 'seat'
      | 'trump_suit'
      | 'your_hand'
      | 'bids_so_far'
      | 'tricks_won_so_far'
      | 'current_trick'
      | 'cards_played_this_hand'
      | 'trick_number'
      | 'legal_cards'
    >();
    // @ts-expect-error a hidden-hands field is not part of PlayInput
    const bad: PlayInput = { ...LEAD, hidden_hands: [['AD']] };
    expect(bad).toBeDefined();
  });
});

describe('playInputFromView', () => {
  it('builds the PlayInput of the deciding seat from a view and the history', () => {
    const cards = (ids: string[]) => ids.map((id) => parseCard(id, FRENCH_52));
    const plays = (xs: { seat: number; card: string }[]) =>
      xs.map((p) => ({ seat: p.seat, card: parseCard(p.card, FRENCH_52) }));
    const view = {
      you: 0,
      seats: [
        { seat: 0, cardCount: 2, bid: 1, tricksWon: 0 },
        { seat: 1, cardCount: 3, bid: 1, tricksWon: 0 },
        { seat: 2, cardCount: 2, bid: 0, tricksWon: 1 },
        { seat: 3, cardCount: 1, bid: 1, tricksWon: 0 },
      ],
      handPlan: [3],
      handIndex: 0,
      dealer: 3,
      trumpCard: null,
      trumpCardInDealerHand: false,
      yourHand: cards(['8S', '10S']),
      currentTrick: plays([
        { seat: 2, card: '7S' },
        { seat: 3, card: '9S' },
      ]),
    } as unknown as PlayerView;
    const knowledge = {
      playedTricks: [
        {
          winner: 2,
          plays: plays([
            { seat: 0, card: '5S' },
            { seat: 1, card: '3D' },
            { seat: 2, card: 'KS' },
            { seat: 3, card: '2S' },
          ]),
        },
      ],
      deck: FRENCH_52,
      trumpSuit: null,
      legalPlays: (hand: { suit: string }[]) => hand,
    } as unknown as PlayKnowledge;
    expect(playInputFromView(view, knowledge)).toEqual(FOLLOW);
    expect(() => playInputFromView(view, { ...knowledge, playedTricks: null })).toThrow(/history/);
    expect(() => playInputFromView({ ...view, you: null }, knowledge)).toThrow(/you/);
  });
});
