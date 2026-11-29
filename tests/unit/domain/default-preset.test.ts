// The shipped argentina-fidepo default (spec 14 FR-1400..FR-1403, FR-1450, FR-1445 plan lengths;
// VC-1400, VC-1401, VC-1403, VC-1447, VC-1460). Expected values are written by hand, independent
// of the preset constants; the pre-change presets come from LEGACY_PRESETS.
import { describe, expect, it } from 'vitest';
import { PRESET_LABELS } from '@/app/api/_lib/presets';
import { DEFAULT_PRESET_ID, getPreset, PRESET_IDS } from '@/src/domain/presets';
import type { RuleSet } from '@/src/domain/rules';
import { RuleSetSchema } from '@/src/domain/schemas';
import { createGame } from '@/src/engine/engine';
import { makeSeats } from '../engine/helpers';
import { LEGACY_PRESETS } from '../support/legacy-presets';

const FRENCH_52_LITERAL = {
  id: 'french-52',
  suits: ['S', 'H', 'D', 'C'],
  ranksHighToLow: ['A', 'K', 'Q', 'J', '10', '9', '8', '7', '6', '5', '4', '3', '2'],
  removeRanksForPlayers: {},
};

const NEW_ARGENTINA = {
  id: 'argentina-fidepo',
  deck: FRENCH_52_LITERAL,
  players: { min: 3, max: 6 },
  handSequence: [
    { kind: 'range', from: 1, to: 'max' },
    { kind: 'repeat', cards: 'max', times: 1 },
    { kind: 'range', from: 'max', to: 1 },
  ],
  trump: { source: 'next-stock-card-or-dealer-last', noTrumpOnMaxHand: true },
  bidding: { dealerRestriction: true, dealerRestrictionExemptCardCounts: [] },
  play: {
    mustFollowSuit: true,
    mustTrumpWhenVoid: false,
    mustBeatLedSuit: false,
    beatNotRequiredAfterTrumped: false,
    mustOvertrump: false,
    whenCannotOvertrump: 'any-trump',
  },
  scoring: { kind: 'bonus-plus-tricks', bonus: 10, perTrick: 1, missedPerTrick: 1 },
  tieBreak: 'fewest-misses',
};

// prettier-ignore
const PLANS: Record<number, number[]> = {
  3: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 17, 17, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  4: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 13, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  5: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1],
  6: [1, 2, 3, 4, 5, 6, 7, 8, 8, 8, 7, 6, 5, 4, 3, 2, 1],
};

describe('VC-1400 getPreset("argentina-fidepo") is the new default', () => {
  it('deep-equals the spec literal and round-trips through JSON', () => {
    const rules = getPreset('argentina-fidepo');
    expect(rules).toStrictEqual(NEW_ARGENTINA);
    const parsed = RuleSetSchema.parse(JSON.parse(JSON.stringify(rules)));
    expect(parsed).toStrictEqual(NEW_ARGENTINA);
  });
});

describe('VC-1401 hand plans of the default preset (full literal arrays)', () => {
  it.each([3, 4, 5, 6])('%i players', (players) => {
    const { state } = createGame({
      gameId: 'plan',
      rules: getPreset('argentina-fidepo'),
      seats: makeSeats(players),
      seed: 'plan-seed',
    });
    expect(state.handPlan).toEqual(PLANS[players]);
    expect(state.handPlan).toHaveLength([0, 0, 0, 35, 27, 21, 17][players]);
  });
});

describe('VC-1403 the other three presets are unchanged', () => {
  it.each(['spain-ludoteka', 'gamerules', 'mexico-bazas'] as const)('%s', (id) => {
    const rules: RuleSet = getPreset(id);
    expect(rules).toStrictEqual(LEGACY_PRESETS[id]);
    expect('noTrumpOnMaxHand' in rules.trump).toBe(false);
  });
});

describe('VC-1447 ids and default id are unchanged', () => {
  it('PRESET_IDS and DEFAULT_PRESET_ID', () => {
    expect(PRESET_IDS).toEqual(['argentina-fidepo', 'spain-ludoteka', 'gamerules', 'mexico-bazas']);
    expect(DEFAULT_PRESET_ID).toBe('argentina-fidepo');
  });
});

describe('VC-1460 PRESET_LABELS', () => {
  it('argentina-fidepo keeps its name and has the new description', () => {
    expect(PRESET_LABELS['argentina-fidepo'].name).toBe('Argentina (F.I.DE.PO.)');
    expect(PRESET_LABELS['argentina-fidepo'].description).toBe(
      'French 52-card deck; hands go up from 1 card to the maximum, one more maximum hand, then back down to 1; maximum hands have no trump and a player void in the led suit may play any card.',
    );
    expect(PRESET_LABELS['argentina-fidepo'].description.length).toBeLessThanOrEqual(200);
  });
});
