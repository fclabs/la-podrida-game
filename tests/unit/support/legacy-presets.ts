import { FRENCH_52, SPANISH_40 } from '../../../src/domain/decks';
import type { PresetId, RuleSet } from '../../../src/domain/rules';

/*
 * Verbatim copies of the four presets as they were before spec 14 (default ruleset update).
 * Tests that need "the pre-change rules" use these literals, never `getPreset` for old values.
 * This is a plain module (not a test file), so it is not collected by vitest.
 */
const ARGENTINA_FIDEPO_LEGACY: RuleSet = {
  id: 'argentina-fidepo',
  deck: structuredClone(FRENCH_52),
  players: { min: 3, max: 6 },
  handSequence: [
    { kind: 'range', from: 'max', to: 5 },
    { kind: 'repeat', cards: 4, times: 'players' },
    { kind: 'range', from: 5, to: 'max' },
  ],
  trump: { source: 'next-stock-card-or-dealer-last' },
  bidding: { dealerRestriction: true, dealerRestrictionExemptCardCounts: [] },
  play: {
    mustFollowSuit: true,
    mustTrumpWhenVoid: true,
    mustBeatLedSuit: false,
    beatNotRequiredAfterTrumped: false, // unused
    mustOvertrump: false,
    whenCannotOvertrump: 'any-trump', // unused
  },
  scoring: { kind: 'bonus-plus-tricks', bonus: 10, perTrick: 1, missedPerTrick: 1 },
  tieBreak: 'fewest-misses',
};

const SPAIN_LUDOTEKA_LEGACY: RuleSet = {
  id: 'spain-ludoteka',
  deck: structuredClone(SPANISH_40),
  players: { min: 3, max: 6 },
  handSequence: [
    { kind: 'range', from: 1, to: { offset: ['max', -1] } },
    { kind: 'repeat', cards: 'max', times: 'players' },
    { kind: 'range', from: { offset: ['max', -1] }, to: 1 },
  ],
  trump: { source: 'next-stock-card-or-dealer-last' },
  bidding: { dealerRestriction: true, dealerRestrictionExemptCardCounts: [1] },
  play: {
    mustFollowSuit: true,
    mustTrumpWhenVoid: true,
    mustBeatLedSuit: true,
    beatNotRequiredAfterTrumped: false,
    mustOvertrump: true,
    whenCannotOvertrump: 'any-trump',
  },
  scoring: { kind: 'spanish', bonus: 10, perTrick: 5, missPenaltyPerTrick: 5 },
  tieBreak: 'fewest-misses',
};

const GAMERULES_LEGACY: RuleSet = {
  id: 'gamerules',
  deck: structuredClone(FRENCH_52),
  players: { min: 3, max: 7 },
  handSequence: [
    { kind: 'range', from: { min: [10, 'max'] }, to: 1 },
    { kind: 'range', from: 2, to: { min: [10, 'max'] } },
  ],
  trump: { source: 'next-stock-card-or-dealer-last' },
  bidding: { dealerRestriction: true, dealerRestrictionExemptCardCounts: [] },
  play: {
    mustFollowSuit: true,
    mustTrumpWhenVoid: true,
    mustBeatLedSuit: false,
    beatNotRequiredAfterTrumped: false, // unused
    mustOvertrump: false,
    whenCannotOvertrump: 'any-trump', // unused
  },
  scoring: { kind: 'bonus-plus-bid', bonus: 10 },
  tieBreak: 'fewest-misses',
};

const MEXICO_BAZAS_LEGACY: RuleSet = {
  id: 'mexico-bazas',
  deck: structuredClone(FRENCH_52),
  players: { min: 3, max: 7 },
  handSequence: [
    { kind: 'range', from: 3, to: 6 },
    { kind: 'repeat', cards: 7, times: 'players' },
    { kind: 'range', from: 6, to: 3 },
  ],
  trump: { source: 'next-stock-card-or-dealer-last' },
  bidding: { dealerRestriction: true, dealerRestrictionExemptCardCounts: [] },
  play: {
    mustFollowSuit: true,
    mustTrumpWhenVoid: true,
    mustBeatLedSuit: true,
    beatNotRequiredAfterTrumped: true,
    mustOvertrump: true,
    whenCannotOvertrump: 'any-trump',
  },
  scoring: { kind: 'spanish', bonus: 10, perTrick: 5, missPenaltyPerTrick: 5 },
  tieBreak: 'fewest-misses',
};

/** The four pre-spec-14 presets, deep-cloned on each access of the module (do not mutate). */
export const LEGACY_PRESETS: Record<PresetId, RuleSet> = {
  'argentina-fidepo': ARGENTINA_FIDEPO_LEGACY,
  'spain-ludoteka': SPAIN_LUDOTEKA_LEGACY,
  gamerules: GAMERULES_LEGACY,
  'mexico-bazas': MEXICO_BAZAS_LEGACY,
};
