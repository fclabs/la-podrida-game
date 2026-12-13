// Spec 20 split-play-v1 / single-play-v1: VC-2010..VC-2014 and VC-2023 (TypeScript half), on the
// synthetic Iteration 8 models and predictions fixture.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCard } from '@/src/domain/cards';
import { FRENCH_52, SPANISH_40 } from '@/src/domain/decks';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, PlayKnowledge, Rng } from '@/src/domain/types';
import type { PlayInput } from '@/src/players/features/play-features';
import { parsePlayModel, type PlayModel } from '@/src/players/models/play-model';
import { toBidPolicy } from '@/src/players/policies/to-bid';
import { createSinglePlayPolicy, createSplitPlayPolicy } from '@/src/players/policies/split-play';
import { UnsupportedDeckError } from '@/src/players/strategies/baseline';
import { makeStubKnowledge } from '../support/play-knowledge';

const root = resolve(__dirname, '../../..');
const readJson = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(root, 'tests/fixtures', name), 'utf8'));

interface Case {
  input: PlayInput;
  legal_cards: string[];
  regime: 'trump' | 'no_trump';
  predictions: Record<'trump' | 'notrump' | 'single', number[]>;
  chosen: { split: string; single: string };
}
const cases = (readJson('play-synthetic-predictions.json') as { cases: Case[] }).cases;
const trump = parsePlayModel(readJson('play-synthetic-model-trump.json'));
const notrump = parsePlayModel(readJson('play-synthetic-model-notrump.json'));
const single = parsePlayModel(readJson('play-synthetic-model-single.json'));

/** A rng that fails the test when read, and counts reads. */
function trapRng(): Rng & { reads: number } {
  const rng = {
    reads: 0,
    int(): number {
      rng.reads += 1;
      throw new Error('rng read');
    },
    shuffle(): never {
      rng.reads += 1;
      throw new Error('rng read');
    },
  };
  return rng;
}

const cardsOf = (ids: readonly string[]) => ids.map((id) => parseCard(id, FRENCH_52));

/** The view, moves and knowledge of a fixture decision (only what the policy reads). */
function decision(input: PlayInput, overrides: Partial<PlayKnowledge> = {}) {
  const n = input.n_players;
  const view = {
    you: input.seat,
    seats: Array.from({ length: n }, (_, seat) => ({
      seat,
      cardCount: 0,
      bid: input.bids_so_far[seat],
      tricksWon: input.tricks_won_so_far[seat],
    })),
    handPlan: [input.cards_dealt],
    handIndex: 0,
    dealer: input.dealer,
    trumpCard: null,
    trumpCardInDealerHand: false,
    yourHand: cardsOf(input.your_hand),
    currentTrick: input.current_trick.map((p) => ({
      seat: p.seat,
      card: parseCard(p.card, FRENCH_52),
    })),
  } as unknown as PlayerView;
  const played = input.cards_played_this_hand.slice(
    0,
    input.cards_played_this_hand.length - input.current_trick.length,
  );
  const playedTricks: {
    winner: number;
    plays: { seat: number; card: ReturnType<typeof parseCard> }[];
  }[] = [];
  for (let t = 0; t < played.length / n; t += 1) {
    playedTricks.push({
      winner: 0,
      plays: cardsOf(played.slice(t * n, (t + 1) * n)).map((card, i) => ({ seat: i, card })),
    });
  }
  const legal = cardsOf(input.legal_cards);
  const knowledge = makeStubKnowledge({
    playedTricks,
    trumpSuit: input.trump_suit,
    legalPlays: () => [...legal],
    ...overrides,
  });
  const moves: LegalMove[] = legal.map((card) => ({
    id: `play:${card.rank}${card.suit}`,
    move: { type: 'play', seat: input.seat, card },
  }));
  return { view, moves, knowledge };
}

const idOf = (move: LegalMove) => move.id.slice('play:'.length);

/** Index of the first maximum. */
function argmax(values: number[]): number {
  return values.reduce((best, v, i) => (v > values[best] ? i : best), 0);
}

describe('VC-2010 split-play-v1 on the synthetic fixture', () => {
  const policy = createSplitPlayPolicy({ trump, notrump });
  const multi = cases.filter((c) => c.legal_cards.length >= 2);

  it('is named split-play-v1 and the fixture covers both regimes with ties', () => {
    expect(policy.name).toBe('split-play-v1');
    expect(multi.some((c) => c.regime === 'trump')).toBe(true);
    expect(multi.some((c) => c.regime === 'no_trump')).toBe(true);
    expect(
      multi.some((c) => {
        const p = c.predictions.trump;
        return p.filter((v) => v === Math.max(...p)).length > 1;
      }),
    ).toBe(true);
  });

  it('returns the argmax of the regime model (ties to the first), always a legal move', () => {
    for (const c of multi) {
      const { view, moves, knowledge } = decision(c.input);
      const got = policy.choose(view, moves, trapRng(), knowledge);
      expect(moves).toContain(got);
      const model = c.regime === 'trump' ? c.predictions.trump : c.predictions.notrump;
      expect(idOf(got)).toBe(c.legal_cards[argmax(model)]);
      expect(idOf(got)).toBe(c.chosen.split);
    }
  });

  it('breaks a tie to the first legal move: reordering the moves reorders the pick', () => {
    const tied = multi.find((c) => {
      const p = c.regime === 'trump' ? c.predictions.trump : c.predictions.notrump;
      return p.length === 2 && p[0] === p[1];
    });
    expect(tied).toBeDefined();
    if (tied === undefined) return;
    const flipped = { ...tied.input, legal_cards: [...tied.legal_cards].reverse() };
    const { view, moves, knowledge } = decision(flipped);
    expect(idOf(policy.choose(view, moves, trapRng(), knowledge))).toBe(tied.legal_cards[1]);
  });
});

describe('VC-2014 single-play-v1', () => {
  const policy = createSinglePlayPolicy({ single });
  it('returns the argmax of the single model on trump and no-trump states', () => {
    expect(policy.name).toBe('single-play-v1');
    const multi = cases.filter((c) => c.legal_cards.length >= 2);
    expect(new Set(multi.map((c) => c.regime))).toEqual(new Set(['trump', 'no_trump']));
    for (const c of multi) {
      const { view, moves, knowledge } = decision(c.input);
      const got = policy.choose(view, moves, trapRng(), knowledge);
      expect(idOf(got)).toBe(c.legal_cards[argmax(c.predictions.single)]);
      expect(idOf(got)).toBe(c.chosen.single);
    }
  });
});

/** A model with a counter on every read of its trees. */
function counted(model: PlayModel): { model: PlayModel; reads: () => number } {
  let reads = 0;
  const proxy = new Proxy(model, {
    get(target, key, receiver) {
      if (key === 'trees') reads += 1;
      return Reflect.get(target, key, receiver) as unknown;
    },
  });
  return { model: proxy, reads: () => reads };
}

describe('VC-2011 forced moves and missing history', () => {
  const multi = cases.find((c) => c.legal_cards.length >= 2) as Case;

  it('returns the only legal move without evaluating any model', () => {
    const a = counted(trump);
    const b = counted(notrump);
    const s = counted(single);
    const policies = [
      createSplitPlayPolicy({ trump: a.model, notrump: b.model }),
      createSinglePlayPolicy({ single: s.model }),
    ];
    const one = { ...multi.input, legal_cards: [multi.legal_cards[0]] };
    for (const policy of policies) {
      const { view, moves, knowledge } = decision(one);
      expect(policy.choose(view, moves, trapRng(), knowledge)).toBe(moves[0]);
    }
    // a forced move wins over every other condition, even a deck the models cannot score
    const spanish = decision(one, { deck: SPANISH_40, playedTricks: null });
    expect(policies[0].choose(spanish.view, spanish.moves, trapRng(), spanish.knowledge)).toBe(
      spanish.moves[0],
    );
    expect([a.reads(), b.reads(), s.reads()]).toEqual([0, 0, 0]);
    // and the counter does move when a model is evaluated
    const { view, moves, knowledge } = decision(multi.input);
    policies[0].choose(view, moves, trapRng(), knowledge);
    policies[1].choose(view, moves, trapRng(), knowledge);
    expect(a.reads() + b.reads()).toBeGreaterThan(0);
    expect(s.reads()).toBeGreaterThan(0);
  });

  it('with playedTricks null returns to-bid-v1 choice and does not throw', () => {
    const c = multi;
    const { view, moves, knowledge } = decision(c.input, { playedTricks: null });
    const expected = toBidPolicy.choose(view, moves, trapRng(), knowledge);
    for (const policy of [
      createSplitPlayPolicy({ trump, notrump }),
      createSinglePlayPolicy({ single }),
    ]) {
      expect(policy.choose(view, moves, trapRng(), knowledge)).toBe(expected);
    }
  });

  it('throws on no legal move', () => {
    const { view, knowledge } = decision(multi.input);
    expect(() =>
      createSplitPlayPolicy({ trump, notrump }).choose(view, [], trapRng(), knowledge),
    ).toThrow(/no legal move/);
  });
});

describe('VC-2012 determinism and rng', () => {
  it('same input twice gives the same output and the rng is never read', () => {
    const policy = createSplitPlayPolicy({ trump, notrump });
    for (const c of cases.filter((x) => x.legal_cards.length >= 2).slice(0, 60)) {
      const { view, moves, knowledge } = decision(c.input);
      const rng = trapRng();
      const first = policy.choose(view, moves, rng, knowledge);
      const second = policy.choose(view, moves, rng, knowledge);
      expect(second).toBe(first);
      expect(rng.reads).toBe(0);
    }
  });
});

describe('VC-2013 deck', () => {
  it('throws UnsupportedDeckError for a spanish-40 decision with at least 2 legal moves', () => {
    const c = cases.find((x) => x.legal_cards.length >= 2) as Case;
    const { view, moves, knowledge } = decision(c.input, { deck: SPANISH_40 });
    for (const policy of [
      createSplitPlayPolicy({ trump, notrump }),
      createSinglePlayPolicy({ single }),
    ]) {
      expect(() => policy.choose(view, moves, trapRng(), knowledge)).toThrow(UnsupportedDeckError);
    }
  });
});

describe('VC-2023 regime comes from trumpSuit only', () => {
  // Two handcrafted models over the same 29 features: `high` prefers rank_value > 8, `low` the rest.
  const stump = (leftValue: number, rightValue: number): PlayModel['trees'][number] => ({
    feature: [17, -2, -2],
    threshold: [8, 0, 0],
    left: [1, 0, 0],
    right: [2, 0, 0],
    value: [0, leftValue, rightValue],
  });
  const make = (name: PlayModel['model'], tree: PlayModel['trees'][number]): PlayModel => ({
    ...trump,
    model: name,
    base_score: 0,
    trees: [tree],
  });
  const high = make('trump', stump(0, 1));
  const low = make('notrump', stump(1, 0));
  const input: PlayInput = {
    n_players: 4,
    cards_dealt: 3,
    dealer: 3,
    seat: 0,
    trump_suit: null,
    your_hand: ['10H', '5S', '2D'],
    bids_so_far: [1, 1, 0, 1],
    tricks_won_so_far: [0, 0, 0, 0],
    current_trick: [],
    cards_played_this_hand: [],
    trick_number: 0,
    legal_cards: ['5S', '10H', '2D'],
  };
  const french = ['argentina-fidepo', 'spain-ludoteka', 'gamerules', 'mexico-bazas']
    .map((id) => getPreset(id))
    .filter((preset) => preset.deck.id === 'french-52');

  it('covers argentina-fidepo and every other french-52 preset', () => {
    expect(french.map((p) => p.id)).toEqual(['argentina-fidepo', 'gamerules', 'mexico-bazas']);
  });

  for (const preset of french) {
    it(`${preset.id}: trumpSuit null -> notrump model, non-null -> trump model`, () => {
      const policy = createSplitPlayPolicy({ trump: high, notrump: low });
      const rules = {
        mustFollowSuit: preset.play.mustFollowSuit,
        mustTrumpWhenVoid: preset.play.mustTrumpWhenVoid,
        mustOvertrump: preset.play.mustOvertrump,
        whenCannotOvertrump: preset.play.whenCannotOvertrump,
      };
      const without = decision(input, { deck: preset.deck, rules, trumpSuit: null });
      const picked = policy.choose(without.view, without.moves, trapRng(), without.knowledge);
      expect(idOf(picked)).toBe('5S'); // low model: 5S and 2D tie, the first wins
      const withTrump = decision({ ...input, trump_suit: 'H' }, { deck: preset.deck, rules });
      const pickedT = policy.choose(
        withTrump.view,
        withTrump.moves,
        trapRng(),
        withTrump.knowledge,
      );
      expect(idOf(pickedT)).toBe('10H'); // `high`
    });
  }
});
