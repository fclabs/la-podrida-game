// plan-play-v1-explore (spec 20 FR-2001, BR-2005; VC-2001).
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { rngFromSource } from '@/src/engine/rng';
import { createAiPlayer } from '@/src/players/ai-player';
import {
  EXPLORE_PLAY_PERCENT,
  createPlanPlayExplorePolicy,
} from '@/src/players/policies/plan-play-explore';
import { planPlayPolicy } from '@/src/players/policies/plan-play';
import { getPlayPolicy } from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { recordingStrategy } from '../support/record-decisions';

interface Rec {
  view: PlayerView;
  moves: LegalMove[];
  knowledge: PlayKnowledge;
}

/** Real mid-hand decisions with at least `minMoves` legal moves, from random-strategy games. */
function recordDecisions(count: number, minMoves: number): Rec[] {
  const out: Rec[] = [];
  for (let g = 0; out.length < count && g < 200; g += 1) {
    const n = 3 + (g % 4);
    const seats: SeatInfo[] = Array.from({ length: n }, (_, i) => ({
      seat: i,
      playerId: `p-${i}`,
      name: `P ${i}`,
      kind: 'ai' as const,
    }));
    const state = createGame({
      gameId: `ex-${g}`,
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: `ex-${g}`,
    }).state;
    const game: Rec[] = [];
    const strategy = recordingStrategy(randomStrategy, ({ view, moves, knowledge }) => {
      if (
        moves.length >= minMoves &&
        moves[0].move.type === 'play' &&
        knowledge?.playedTricks &&
        knowledge.playedTricks.length > 0
      ) {
        game.push({ view, moves, knowledge });
      }
    });
    runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
    for (let i = 0; i < game.length && out.length < count; i += 7) out.push(game[i]);
  }
  return out;
}

/** An rng over a deterministic uint32 sequence that counts the raw values drawn. */
function countingRng(seed: number, skip = 0): { rng: Rng; drawn: () => number } {
  let state = seed >>> 0 || 1;
  let count = 0;
  const next = (): number => {
    state ^= state << 13;
    state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    count += 1;
    return state;
  };
  for (let i = 0; i < skip; i += 1) next();
  count = 0;
  return { rng: rngFromSource(next), drawn: () => count };
}

/** A stub rng whose `int` returns the scripted values in order and records each call. */
function scriptedRng(values: number[]): { rng: Rng; calls: [number, number][] } {
  const calls: [number, number][] = [];
  const rng: Rng = {
    int(min, max) {
      calls.push([min, max]);
      const v = values.shift();
      if (v === undefined) throw new Error('scriptedRng: no more values');
      return v;
    },
    shuffle: () => {
      throw new Error('scriptedRng: shuffle not expected');
    },
  };
  return { rng, calls };
}

/** An rng whose first `int` calls return `values` (recorded in `calls`), then delegates to `tail`. */
function leadingRng(values: number[], tail: Rng): { rng: Rng; calls: [number, number][] } {
  const pending = [...values];
  const calls: [number, number][] = [];
  const rng: Rng = {
    int(min, max) {
      calls.push([min, max]);
      const v = pending.shift();
      return v === undefined ? tail.int(min, max) : v;
    },
    shuffle: (items) => tail.shuffle(items),
  };
  return { rng, calls };
}

const policy = createPlanPlayExplorePolicy();
const recs3 = recordDecisions(200, 3);
const recs2 = recordDecisions(40, 2);

describe('VC-2001 plan-play-v1-explore', () => {
  it('is named plan-play-v1-explore and registered', () => {
    expect(policy.name).toBe('plan-play-v1-explore');
    expect(getPlayPolicy('plan-play-v1-explore').name).toBe('plan-play-v1-explore');
    expect(EXPLORE_PLAY_PERCENT).toBe(10);
  });

  it('with a stub returning 0 then k draws exactly those two values and returns the k-th move', () => {
    expect(recs3.length).toBeGreaterThan(50);
    for (const { view, moves, knowledge } of recs3.slice(0, 50)) {
      for (const k of [0, moves.length - 1]) {
        const { rng, calls } = scriptedRng([0, k]);
        expect(policy.choose(view, moves, rng, knowledge)).toBe(moves[k]);
        expect(calls).toEqual([
          [0, 99],
          [0, moves.length - 1],
        ]);
      }
    }
  });

  it('values 0..9 explore and 10..99 do not', () => {
    const { view, moves, knowledge } = recs3[0];
    const last = moves.length - 1;
    for (const v of [0, 9]) {
      const lead = leadingRng([v, last], countingRng(5).rng);
      expect(policy.choose(view, moves, lead.rng, knowledge)).toBe(moves[last]);
      expect(lead.calls).toHaveLength(2);
    }
    for (const v of [10, 99]) {
      const lead = leadingRng([v], countingRng(5).rng);
      const chosen = policy.choose(view, moves, lead.rng, knowledge);
      expect(lead.calls[0]).toEqual([0, 99]);
      expect(chosen).toBe(planPlayPolicy.choose(view, moves, countingRng(5).rng, knowledge));
    }
  });

  it('with a stub returning 99 draws one value, then returns what plan-play-v1 returns on a copy taken after it', () => {
    for (const { view, moves, knowledge } of recs3.slice(0, 40)) {
      const seed = 12345 + moves.length;
      const tail = countingRng(seed);
      const lead = leadingRng([99], tail.rng);
      const got = policy.choose(view, moves, lead.rng, knowledge);
      expect(lead.calls[0]).toEqual([0, 99]);
      // The 99 consumed nothing from the seeded stream, so a fresh stream with the same seed is an
      // identical copy of the state right after the explore draw.
      const copy = countingRng(seed);
      expect(got).toBe(planPlayPolicy.choose(view, moves, copy.rng, knowledge));
      expect(tail.drawn()).toBe(copy.drawn());
    }
  });

  it('with one legal move returns it and reads no rng', () => {
    const { view, knowledge } = recs2[0];
    const only = recs2[0].moves.slice(0, 1);
    const { rng, calls } = scriptedRng([]);
    expect(policy.choose(view, only, rng, knowledge)).toBe(only[0]);
    expect(calls).toEqual([]);
    const c = countingRng(7);
    policy.choose(view, only, c.rng, knowledge);
    expect(c.drawn()).toBe(0);
  });

  it('throws on no legal move', () => {
    const { view, knowledge } = recs2[0];
    expect(() => policy.choose(view, [], countingRng(1).rng, knowledge)).toThrow(/no legal move/);
  });

  it('over 10,000 draws with L >= 3 the share differing from plan-play-v1 is between 5% and 10%', () => {
    let differ = 0;
    const total = 10_000;
    for (let i = 0; i < total; i += 1) {
      const { view, moves, knowledge } = recs3[i % recs3.length];
      const seed = 1000 + i;
      // Explore policy on a seeded stream; record the position after its first draw.
      const src = countingRng(seed);
      let calls = 0;
      let afterFirst = 0;
      const counted: Rng = {
        int(min, max) {
          const v = src.rng.int(min, max);
          calls += 1;
          if (calls === 1) afterFirst = src.drawn();
          return v;
        },
        shuffle: (items) => src.rng.shuffle(items),
      };
      const chosen = policy.choose(view, moves, counted, knowledge);
      // Identical copy of the state taken after the explore draw: skip `afterFirst` raw values.
      const copy = countingRng(seed, afterFirst);
      const reference = planPlayPolicy.choose(view, moves, copy.rng, knowledge);
      if (chosen !== reference) differ += 1;
    }
    const share = differ / total;
    expect(share).toBeGreaterThanOrEqual(0.05);
    expect(share).toBeLessThanOrEqual(0.1);
  }, 120_000);
});
