// Spec 17 iteration 1: `HandState.playedTricks` (FR-1700, VC-1700, VC-1701, VC-1771, VC-1773).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GameStateSchema, HandStateSchema } from '@/src/domain/schemas';
import type { GameState, HandState } from '@/src/domain/types';
import { MemoryObjectStore } from '@/src/storage/memory-store';
import { getJson, putJson } from '@/src/storage/object-store';
import { applyMove, createGame, currentActor, legalMoves } from '@/src/engine/engine';
import { LEGACY_PRESETS } from '../support/legacy-presets';
import { makeSeats } from './helpers';

/** A 3-player legacy mexico-bazas game: hand 0 is 3 cards each (3 tricks). */
function newSmallGame(): GameState {
  const rules = structuredClone(LEGACY_PRESETS['mexico-bazas']);
  const { state } = createGame({ gameId: 'g', rules, seats: makeSeats(3), seed: 'pt-1' });
  return state;
}

function firstLegal(state: GameState): string {
  const actor = currentActor(state) as number;
  return legalMoves(state, actor)[0].id;
}

describe('VC-1700 playedTricks grows with every completed trick', () => {
  it('records each trick in order, equal to lastTrick, and restarts empty at the next hand', () => {
    let state = newSmallGame();
    expect(state.hand?.playedTricks).toEqual([]);
    const firstHand = state.handIndex;
    let tricksSeen = 0;
    let sawNextHand = false;
    while (currentActor(state) !== null) {
      const before = state.hand as HandState;
      const completedBefore = before.tricksWon.reduce((a, b) => a + b, 0);
      const actor = currentActor(state) as number;
      const t = applyMove(state, actor, firstLegal(state));
      state = t.state;
      if (state.handIndex !== firstHand) {
        // The hand just ended and the next one was dealt in the same step.
        expect(state.hand?.playedTricks).toEqual([]);
        sawNextHand = true;
        break;
      }
      const hand = state.hand as HandState;
      const completedAfter = hand.tricksWon.reduce((a, b) => a + b, 0);
      if (completedAfter > completedBefore) {
        tricksSeen += 1;
        expect(hand.playedTricks).toHaveLength(tricksSeen);
        expect(hand.playedTricks?.[tricksSeen - 1]).toEqual(hand.lastTrick);
        expect(hand.playedTricks?.[tricksSeen - 1].plays).toHaveLength(3);
      } else {
        expect(hand.playedTricks).toHaveLength(tricksSeen);
      }
    }
    expect(tricksSeen).toBe(2); // the last trick of the hand is recorded in the step that deals the next hand
    expect(sawNextHand).toBe(true);
  });
});

describe('VC-1701 a legacy mid-hand state keeps the field absent', () => {
  it('stays absent after a trick and the game plays to game-over', () => {
    let legacy = newSmallGame();
    const strip = (s: GameState) => {
      if (s.hand !== null) delete (s.hand as HandState).playedTricks;
    };
    strip(legacy);
    let guard = 0;
    while (currentActor(legacy) !== null && guard++ < 10_000) {
      const prevIndex = legacy.handIndex;
      legacy = applyMove(legacy, currentActor(legacy) as number, firstLegal(legacy)).state;
      if (prevIndex === 0 && legacy.handIndex === 0 && legacy.hand !== null) {
        expect(legacy.hand).not.toHaveProperty('playedTricks');
      }
    }
    expect(legacy.phase).toBe('game-over');
  });
});

describe('VC-1773 schema', () => {
  const hand = (): Record<string, unknown> => {
    const state = newSmallGame();
    return structuredClone(state.hand) as unknown as Record<string, unknown>;
  };

  it('parses a hand with playedTricks and one without', () => {
    const h = hand();
    h.playedTricks = [{ winner: 1, plays: [{ seat: 1, card: { suit: 'S', rank: 'A' } }] }];
    expect(HandStateSchema.safeParse(h).success).toBe(true);
    delete h.playedTricks;
    expect(HandStateSchema.safeParse(h).success).toBe(true);
  });

  it('rejects unknown keys on the hand and inside a played trick', () => {
    const h = hand();
    expect(HandStateSchema.safeParse({ ...h, extra: 1 }).success).toBe(false);
    expect(
      HandStateSchema.safeParse({ ...h, playedTricks: [{ winner: 0, plays: [], extra: 1 }] })
        .success,
    ).toBe(false);
  });

  it('docs/deployment.md states the rollback limit', () => {
    const text = readFileSync('docs/deployment.md', 'utf8');
    expect(text).toMatch(/Rollback limit/);
    expect(text).toMatch(/playedTricks/);
  });
});

describe('VC-1771 a pre-spec stored game round-trips unchanged', () => {
  it('saves and loads a mid-hand state without playedTricks unchanged', async () => {
    let state = newSmallGame();
    delete (state.hand as HandState).playedTricks;
    for (let i = 0; i < 7; i++) {
      state = applyMove(state, currentActor(state) as number, firstLegal(state)).state;
    }
    expect(state.hand).not.toHaveProperty('playedTricks');
    const store = new MemoryObjectStore();
    await putJson(store, 'games/g.json', state);
    const loaded = await getJson(store, 'games/g.json', GameStateSchema);
    expect(loaded).toEqual(state);
    // Same JSON content (zod may reorder keys, never adds or drops one).
    expect(JSON.parse(JSON.stringify(loaded))).toEqual(JSON.parse(JSON.stringify(state)));
    expect(loaded?.hand).not.toHaveProperty('playedTricks');
  });
});
