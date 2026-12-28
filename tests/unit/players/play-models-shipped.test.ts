// Spec 20 Iteration 12: the shipped play models (FR-2022, NFR-2002, BR-2001), their feature parity
// fixture (VC-2004), their prediction fixture (VC-2010, VC-2014) and the registry (VC-2000).
import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCard } from '@/src/domain/cards';
import { FRENCH_52 } from '@/src/domain/decks';
import type { LegalMove, PlayerView } from '@/src/domain/types';
import {
  PLAY_FEATURES_VERSION,
  PLAY_FEATURE_NAMES,
  playFeatures,
  type PlayInput,
} from '@/src/players/features/play-features';
import { parsePlayModel, predictPlay } from '@/src/players/models/play-model';
import { PLAY_POLICY_NAMES, STRATEGY_NAMES, getPlayPolicy } from '@/src/players/registry';
import { makeStubKnowledge } from '../support/play-knowledge';

const root = resolve(__dirname, '../../..');
const MODEL_FILES = {
  trump: 'src/players/models/play-trump-v1.json',
  notrump: 'src/players/models/play-notrump-v1.json',
  single: 'src/players/models/play-single-v1.json',
} as const;
const MODEL_HASHES: Record<string, string> = {
  trump: 'ef31ee7147abd32a6f6714db0715a2961ddd00d9b77676a6750ce2957396488c',
  notrump: '589cfa52b73f2aac67921f1fc6cae6645b71947f629a141d8831cb7e5f9b4123',
  single: '24cbcb7b20431a87ab9c4165cefd0da06a22a5c919b644b815f78a697dea2536',
};
const readText = (path: string): string => readFileSync(resolve(root, path), 'utf8');
const models = {
  trump: parsePlayModel(JSON.parse(readText(MODEL_FILES.trump))),
  notrump: parsePlayModel(JSON.parse(readText(MODEL_FILES.notrump))),
  single: parsePlayModel(JSON.parse(readText(MODEL_FILES.single))),
};

describe('VC-2022 / BR-2001: shipped files and names are pinned', () => {
  for (const [key, path] of Object.entries(MODEL_FILES)) {
    it(`${path} has the pinned sha256`, () => {
      const hash = createHash('sha256')
        .update(readFileSync(resolve(root, path)))
        .digest('hex');
      expect(hash).toBe(MODEL_HASHES[key]);
    });
  }

  it('the play policy names are exactly the six released names, in order', () => {
    expect(PLAY_POLICY_NAMES).toEqual([
      'to-bid-v1',
      'plan-play-v1',
      'plan-play-v2',
      'plan-play-v3',
      'plan-play-v1-explore',
      'split-play-v1',
      'single-play-v1',
    ]);
    expect(STRATEGY_NAMES).not.toContain('split-play-v1');
  });
});

describe('VC-2009 / NFR-2002: shipped model files', () => {
  for (const [key, path] of Object.entries(MODEL_FILES)) {
    it(`${path} is within the size cap and loads`, () => {
      expect(statSync(resolve(root, path)).size).toBeLessThanOrEqual(1_500_000);
      const model = models[key as keyof typeof models];
      expect(model.model).toBe(key);
      expect(model.features_version).toBe(PLAY_FEATURES_VERSION);
      expect(model.feature_names).toEqual([...PLAY_FEATURE_NAMES]);
    });
  }
});

interface FeatureFixture {
  features_version: number;
  feature_names: string[];
  rows: number;
  decisions: { input: PlayInput; cards: { card: string; features: number[] }[] }[];
}

describe('VC-2004: the committed feature fixture matches the TypeScript features', () => {
  const fixture = JSON.parse(readText('tests/fixtures/play-features.json')) as FeatureFixture;

  it('has at least 10,000 rows covering every player count, both regimes, leads and voids', () => {
    expect(fixture.features_version).toBe(PLAY_FEATURES_VERSION);
    expect(fixture.feature_names).toEqual([...PLAY_FEATURE_NAMES]);
    const rows = fixture.decisions.reduce((sum, d) => sum + d.cards.length, 0);
    expect(rows).toBe(fixture.rows);
    expect(rows).toBeGreaterThanOrEqual(10_000);
    const inputs = fixture.decisions.map((d) => d.input);
    expect(new Set(inputs.map((i) => i.n_players))).toEqual(new Set([3, 4, 5, 6]));
    expect(new Set(inputs.map((i) => i.trump_suit === null))).toEqual(new Set([true, false]));
    expect(inputs.some((i) => i.current_trick.length === 0)).toBe(true);
    expect(
      inputs.some((i) => {
        if (i.current_trick.length === 0) return false;
        const led = i.current_trick[0].card.slice(-1);
        return !i.your_hand.some((c) => c.slice(-1) === led);
      }),
    ).toBe(true);
  });

  it('every row equals the recomputed TypeScript vector within 1e-9', () => {
    let worst = 0;
    for (const { input, cards } of fixture.decisions) {
      for (const { card, features } of cards) {
        const got = playFeatures(input, card);
        expect(got).toHaveLength(features.length);
        for (let i = 0; i < got.length; i += 1) {
          worst = Math.max(worst, Math.abs(got[i] - features[i]));
        }
      }
    }
    expect(worst).toBeLessThanOrEqual(1e-9);
  });
});

interface PredictionCase {
  input: PlayInput;
  legal_cards: string[];
  regime: 'trump' | 'no_trump';
  predictions: Record<'trump' | 'notrump' | 'single', number[]>;
  chosen: { split: string; single: string };
}

describe('VC-2010 / VC-2014: the prediction fixture on the real models', () => {
  const fixture = JSON.parse(readText('tests/fixtures/play-split-predictions.json')) as {
    features_version: number;
    cases: PredictionCase[];
  };
  const cardsOf = (ids: readonly string[]) => ids.map((id) => parseCard(id, FRENCH_52));

  it('predictPlay matches the stored predictions within 1e-9', () => {
    expect(fixture.cases.length).toBeGreaterThanOrEqual(100);
    expect(new Set(fixture.cases.map((c) => c.regime))).toEqual(new Set(['trump', 'no_trump']));
    let worst = 0;
    for (const c of fixture.cases) {
      for (const key of ['trump', 'notrump', 'single'] as const) {
        c.legal_cards.forEach((card, i) => {
          const got = predictPlay(models[key], playFeatures(c.input, card));
          worst = Math.max(worst, Math.abs(got - c.predictions[key][i]));
        });
      }
    }
    expect(worst).toBeLessThanOrEqual(1e-9);
  });

  it('the registered policies choose the fixture argmax on every sampled state', () => {
    const split = getPlayPolicy('split-play-v1');
    const single = getPlayPolicy('single-play-v1');
    const rng = {
      int(): number {
        throw new Error('rng read');
      },
      shuffle(): never {
        throw new Error('rng read');
      },
    };
    for (const c of fixture.cases) {
      const input = c.input;
      const view = {
        you: input.seat,
        seats: Array.from({ length: input.n_players }, (_, seat) => ({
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
      const playedTricks = [];
      for (let t = 0; t < played.length / input.n_players; t += 1) {
        playedTricks.push({
          winner: 0,
          plays: cardsOf(played.slice(t * input.n_players, (t + 1) * input.n_players)).map(
            (card, seat) => ({ seat, card }),
          ),
        });
      }
      const legal = cardsOf(c.legal_cards);
      const knowledge = makeStubKnowledge({
        playedTricks,
        trumpSuit: input.trump_suit,
        legalPlays: () => [...legal],
      });
      const moves: LegalMove[] = legal.map((card) => ({
        id: `play:${card.rank}${card.suit}`,
        move: { type: 'play', seat: input.seat, card },
      }));
      if (moves.length < 2) continue;
      expect(split.choose(view, moves, rng, knowledge).id).toBe(`play:${c.chosen.split}`);
      expect(single.choose(view, moves, rng, knowledge).id).toBe(`play:${c.chosen.single}`);
    }
  });
});
