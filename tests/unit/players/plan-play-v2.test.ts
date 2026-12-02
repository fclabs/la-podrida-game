// plan-play-v2 (spec 19 FR-1902..1904; VC-1905..VC-1908, VC-1915).
import { describe, expect, it } from 'vitest';
import { cardId, type Card } from '@/src/domain/cards';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { deriveRng } from '@/src/engine/rng';
import { createAiPlayer } from '@/src/players/ai-player';
import {
  ROLLOUT_WORK_V2,
  planPlayV2Policy,
  rolloutBudgetV2,
  scoreCandidates,
} from '@/src/players/policies/plan-play-v2';
import { toBidPolicy } from '@/src/players/policies/to-bid';
import { getPlayPolicy, getStrategy } from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { recordingStrategy } from '../support/record-decisions';
import { rolloutReference } from '../support/reference-rollout';

interface Rec {
  view: PlayerView;
  moves: LegalMove[];
  knowledge: PlayKnowledge;
}

function seatsOf(n: number): SeatInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    seat: i,
    playerId: `p-${i}`,
    name: `P ${i}`,
    kind: 'ai' as const,
  }));
}

/** Real mid-hand decisions with at least two legal moves and a non-empty history. */
function recordDecisions(count: number): Rec[] {
  const out: Rec[] = [];
  for (let g = 0; out.length < count && g < 100; g += 1) {
    const seats = seatsOf(3 + (g % 4));
    const state = createGame({
      gameId: `v2-${g}`,
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: `v2-${g}`,
    }).state;
    const game: Rec[] = [];
    const strategy = recordingStrategy(randomStrategy, ({ view, moves, knowledge }) => {
      if (
        moves.length >= 2 &&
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
    for (let i = 0; i < game.length && out.length < count; i += 9) out.push(game[i]);
  }
  return out;
}
const recorded = recordDecisions(40);

const boom: Rng = {
  int: () => {
    throw new Error('rng used');
  },
  shuffle: () => {
    throw new Error('rng used');
  },
};

describe('VC-1908 budget formula', () => {
  it('K = clamp(floor(ROLLOUT_WORK_V2 / (L x R)), 8, 128) over L 1..17, R 1..120', () => {
    expect(ROLLOUT_WORK_V2).toBeGreaterThanOrEqual(600);
    for (let l = 1; l <= 17; l += 1) {
      for (let r = 1; r <= 120; r += 1) {
        const expected = Math.min(128, Math.max(8, Math.floor(ROLLOUT_WORK_V2 / (l * r))));
        expect(rolloutBudgetV2(l, r)).toBe(expected);
      }
    }
  });
});

describe('VC-1905/VC-1906/VC-1907 policy on recorded decisions', () => {
  it('registers under its name', () => {
    expect(getPlayPolicy('plan-play-v2')).toBe(planPlayV2Policy);
  });

  it('scores every move on K resampled deals that match the tracker constraints', () => {
    expect(recorded.length).toBe(40);
    for (const rec of recorded) {
      const { view, moves, knowledge } = rec;
      const { scores, samples } = scoreCandidates(view, moves, deriveRng('r'), knowledge);
      expect(scores.map((s) => s.move)).toEqual(moves);
      const remaining = view.seats.reduce((a, s) => a + s.cardCount, 0);
      expect(samples.length).toBe(rolloutBudgetV2(moves.length, remaining));
      // Voids: a seat that did not follow the led suit has none of it.
      const voids = new Map<number, Set<string>>();
      for (const t of [...knowledge.playedTricks!.map((x) => x.plays), view.currentTrick]) {
        for (const p of t.slice(1)) {
          if (p.card.suit !== t[0].card.suit) {
            if (!voids.has(p.seat)) voids.set(p.seat, new Set());
            voids.get(p.seat)!.add(t[0].card.suit);
          }
        }
      }
      for (const deal of samples) {
        for (const s of view.seats) {
          if (s.seat === view.you) continue;
          const hand = deal.hands.get(s.seat) as Card[];
          expect(hand.length).toBe(s.cardCount);
          if (!deal.relaxed) {
            for (const c of hand) expect(voids.get(s.seat)?.has(c.suit) ?? false).toBe(false);
          }
        }
        if (view.trumpCard !== null && !view.trumpCardInDealerHand) {
          for (const hand of deal.hands.values()) {
            expect(hand.map(cardId)).not.toContain(cardId(view.trumpCard));
          }
        }
        if (view.trumpCard !== null && view.trumpCardInDealerHand && view.dealer !== view.you) {
          expect((deal.hands.get(view.dealer) as Card[]).map(cardId)).toContain(
            cardId(view.trumpCard),
          );
        }
      }
      expect(scoreCandidates(view, moves, deriveRng('r'), knowledge)).toEqual({ scores, samples });
    }
  });

  it('candidate means equal the reference rollout on the same samples (exact)', () => {
    for (const rec of recorded) {
      const { scores, samples } = scoreCandidates(
        rec.view,
        rec.moves,
        deriveRng('ref'),
        rec.knowledge,
      );
      const cards = rec.moves.map((m) => (m.move as { card: Card }).card);
      expect(rolloutReference(rec.view, rec.knowledge, samples, cards)).toEqual(
        scores.map((s) => s.mean),
      );
    }
  });

  it('chooses the first top-scoring move; ties go to the first move', () => {
    for (const rec of recorded.slice(0, 15)) {
      const { scores } = scoreCandidates(rec.view, rec.moves, deriveRng('t'), rec.knowledge);
      const top = Math.max(...scores.map((s) => s.mean));
      const first = scores.find((s) => s.mean === top)!.move;
      expect(planPlayV2Policy.choose(rec.view, rec.moves, deriveRng('t'), rec.knowledge)).toBe(
        first,
      );
      const flat = { ...rec.knowledge, points: () => 5 };
      expect(planPlayV2Policy.choose(rec.view, rec.moves, deriveRng('t'), flat)).toBe(rec.moves[0]);
    }
  });

  it('reads rng only in tracker.sample and in the single resampling int', () => {
    for (const rec of recorded.slice(0, 15)) {
      const inner = deriveRng('s');
      const sampleStacks: string[] = [];
      const otherStacks: string[] = [];
      const spy: Rng = {
        int: (x, y) => {
          const stack = new Error().stack ?? '';
          (/tracking\/sample\.ts/.test(stack) ? sampleStacks : otherStacks).push(stack);
          return inner.int(x, y);
        },
        shuffle: (items) => {
          const stack = new Error().stack ?? '';
          (/tracking\/sample\.ts/.test(stack) ? sampleStacks : otherStacks).push(stack);
          return inner.shuffle(items);
        },
      };
      planPlayV2Policy.choose(rec.view, rec.moves, spy, rec.knowledge);
      expect(sampleStacks.length).toBeGreaterThan(0);
      expect(otherStacks).toHaveLength(1);
      expect(otherStacks[0]).toMatch(/tracking\/weights\.ts/);
    }
  });

  it('same seed gives the same move; null history is exactly the to-bid-v1 move', () => {
    for (const rec of recorded) {
      const a = planPlayV2Policy.choose(rec.view, rec.moves, deriveRng('d'), rec.knowledge);
      expect(planPlayV2Policy.choose(rec.view, rec.moves, deriveRng('d'), rec.knowledge)).toBe(a);
      const kn = { ...rec.knowledge, playedTricks: null };
      expect(planPlayV2Policy.choose(rec.view, rec.moves, boom, kn)).toBe(
        toBidPolicy.choose(rec.view, rec.moves, boom, kn),
      );
    }
  });

  it('a single legal move is returned without reading rng', () => {
    const rec = recorded[0];
    const only = [rec.moves[0]];
    expect(planPlayV2Policy.choose(rec.view, only, boom, rec.knowledge)).toBe(only[0]);
    expect(
      planPlayV2Policy.choose(rec.view, only, boom, { ...rec.knowledge, playedTricks: null }),
    ).toBe(only[0]);
  });
});

describe('plan-play-v2 full games and VC-1915', () => {
  for (const players of [3, 4, 5, 6]) {
    it(`tree-bid-v3+plan-play-v2 plays 2 seeded ${players}-player games to the end`, () => {
      const strategy = getStrategy('tree-bid-v3+plan-play-v2');
      for (let g = 0; g < 2; g += 1) {
        const seats = seatsOf(players);
        const state = createGame({
          gameId: `full-${players}-${g}`,
          rules: getPreset('argentina-fidepo'),
          seats,
          seed: `full-${players}-${g}`,
        }).state;
        let decisions = 0;
        const checked = recordingStrategy(strategy, ({ moves, chosen }) => {
          decisions += 1;
          expect(moves).toContain(chosen);
        });
        const result = runAiLoop(
          state,
          seats.map((s) => createAiPlayer(s.seat, s.name, checked)),
          { maxMoves: 5000 },
        );
        expect(result.state.phase).toBe('game-over');
        expect(decisions).toBeGreaterThan(0);
      }
    }, 600_000);
  }

  it('VC-1915: returned move and persisted state hold no sampled hand or weight', () => {
    const rec = recorded[0];
    const chosen = planPlayV2Policy.choose(rec.view, rec.moves, deriveRng('x'), rec.knowledge);
    expect(rec.moves).toContain(chosen);
    expect(JSON.stringify(chosen)).toBe(JSON.stringify(rec.moves.find((m) => m === chosen)));
    expect(Object.keys(chosen).sort()).toEqual(Object.keys(rec.moves[0]).sort());

    const seats = seatsOf(3);
    const state = createGame({
      gameId: 'vc1915',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: 'vc1915',
    }).state;
    const strategy = getStrategy('tree-bid-v3+plan-play-v2');
    const result = runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
    const persisted = JSON.stringify({ state: result.state, events: result.events });
    expect(persisted).not.toMatch(
      /"(samples?|weights?|logWeights?|proposals?|deals?|pool|relaxed|ess)"/,
    );
  }, 600_000);
});
