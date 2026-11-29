// Widened schemas for no-trump hands and free play when void (spec 14: VC-1440, VC-1441, VC-1442).
import { describe, expect, it } from 'vitest';
import { PRESET_IDS } from '@/src/domain/presets';
import {
  GameEventSchema,
  GameStateSchema,
  HandResultSchema,
  HandStateSchema,
  RuleSetSchema,
} from '@/src/domain/schemas';
import { createGame } from '@/src/engine/engine';
import { makeInitial } from '../state/support/fixtures';
import { firstMove, makeSeats, playGame } from '../engine/helpers';
import { LEGACY_PRESETS } from '../support/legacy-presets';

type Loose = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const legacy = (): Loose => structuredClone(LEGACY_PRESETS['argentina-fidepo']);

describe('VC-1440 RuleSetSchema: noTrumpOnMaxHand and mustTrumpWhenVoid', () => {
  it('accepts noTrumpOnMaxHand true, false and absent', () => {
    for (const flag of [true, false, undefined]) {
      const rules = legacy();
      if (flag !== undefined) rules.trump.noTrumpOnMaxHand = flag;
      expect(RuleSetSchema.safeParse(rules).success).toBe(true);
    }
  });

  it('accepts mustTrumpWhenVoid true and false', () => {
    for (const flag of [true, false]) {
      const rules = legacy();
      rules.play.mustTrumpWhenVoid = flag;
      expect(RuleSetSchema.safeParse(rules).success).toBe(true);
    }
  });

  it('rejects a non-boolean noTrumpOnMaxHand', () => {
    const rules = legacy();
    rules.trump.noTrumpOnMaxHand = 'yes';
    expect(RuleSetSchema.safeParse(rules).success).toBe(false);
  });

  it('rejects an extra key under trump', () => {
    const rules = legacy();
    rules.trump.extra = true;
    expect(RuleSetSchema.safeParse(rules).success).toBe(false);
  });

  it('rejects a non-boolean mustTrumpWhenVoid', () => {
    const rules = legacy();
    rules.play.mustTrumpWhenVoid = 'no';
    expect(RuleSetSchema.safeParse(rules).success).toBe(false);
  });
});

/** A valid in-progress hand taken from a real game, as a mutable loose copy. */
function liveHand(): Loose {
  const { state } = createGame({
    gameId: 'g-1',
    rules: structuredClone(LEGACY_PRESETS['mexico-bazas']),
    seats: makeSeats(3),
    seed: 'seed-1',
  });
  return structuredClone(state.hand) as Loose;
}

describe('VC-1441 nullable trump in hand state, hand result and hand-dealt event', () => {
  it('accepts a hand with a trump card and suit', () => {
    expect(HandStateSchema.safeParse(liveHand()).success).toBe(true);
  });

  it('accepts a hand whose trumpCard and trumpSuit are both null', () => {
    const hand = liveHand();
    hand.trumpCard = null;
    hand.trumpSuit = null;
    expect(HandStateSchema.safeParse(hand).success).toBe(true);
  });

  it('rejects a null trumpCard with a non-null trumpSuit', () => {
    const hand = liveHand();
    hand.trumpCard = null;
    expect(HandStateSchema.safeParse(hand).success).toBe(false);
  });

  it('rejects a non-null trumpCard with a null trumpSuit', () => {
    const hand = liveHand();
    hand.trumpSuit = null;
    expect(HandStateSchema.safeParse(hand).success).toBe(false);
  });

  it('accepts a HandResult with a null trumpSuit', () => {
    const result = {
      handIndex: 0,
      cardsPerPlayer: 3,
      dealer: 0,
      trumpSuit: null,
      bids: [1, 1, 0],
      tricks: [1, 1, 1],
    };
    expect(HandResultSchema.safeParse(result).success).toBe(true);
    expect(HandResultSchema.safeParse({ ...result, trumpSuit: 'H' }).success).toBe(true);
  });

  it('accepts a hand-dealt event with a null trumpCard', () => {
    const event = {
      type: 'hand-dealt',
      handIndex: 0,
      dealer: 1,
      cardsPerPlayer: 17,
      trumpCard: null,
      trumpCardInDealerHand: false,
    };
    expect(GameEventSchema.safeParse(event).success).toBe(true);
  });

  it('accepts a game state whose hand has no trump', () => {
    const { state } = makeInitial();
    const loose = structuredClone(state) as Loose;
    loose.hand.trumpCard = null;
    loose.hand.trumpSuit = null;
    expect(GameStateSchema.safeParse(loose).success).toBe(true);
  });
});

describe('VC-1442 pre-change values still parse', () => {
  it('parses every LEGACY_PRESETS rule set', () => {
    for (const id of PRESET_IDS) {
      const parsed = RuleSetSchema.parse(LEGACY_PRESETS[id]);
      expect(parsed).toEqual(LEGACY_PRESETS[id]);
      expect(Object.hasOwn(parsed.trump, 'noTrumpOnMaxHand')).toBe(false);
    }
  });

  it('parses the states and event logs of a full game per legacy preset', () => {
    for (const id of PRESET_IDS) {
      const start = createGame({
        gameId: 'g-1',
        rules: structuredClone(LEGACY_PRESETS[id]),
        seats: makeSeats(3),
        seed: 'seed-1',
      });
      const played = playGame(start, firstMove);
      for (const state of [played.states[0], played.states[40], played.final]) {
        expect(GameStateSchema.safeParse(state).success, `${id} state`).toBe(true);
      }
      for (const event of played.events) {
        expect(GameEventSchema.safeParse(event).success, `${id} ${event.type}`).toBe(true);
      }
    }
  });

  it('parses the stored-game fixture state used by the state tests', () => {
    expect(GameStateSchema.safeParse(makeInitial().state).success).toBe(true);
  });
});
