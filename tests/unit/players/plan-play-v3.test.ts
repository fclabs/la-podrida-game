// plan-play-v3 (spec 22 FR-2201..2208, BR-2203; VC-2201..VC-2208, VC-2216).
import { describe, expect, it, vi } from 'vitest';
import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import { getPreset } from '@/src/domain/presets';
import type { PresetId } from '@/src/domain/rules';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { deriveRng } from '@/src/engine/rng';
import { tableViewFor } from '@/src/engine/view';
import { createAiPlayer } from '@/src/players/ai-player';
import { makeRolloutStraight, toBidRule } from '@/src/players/policies/plan-play-v2';
import {
  ROLLOUT_WORK_V3,
  planPlayV3Policy,
  rolloutBudgetV3,
  scoreCandidates,
} from '@/src/players/policies/plan-play-v3';
import { chooseRolloutV2Card } from '@/src/players/policies/rollout-v2';
import { toBidPolicy } from '@/src/players/policies/to-bid';
import {
  getPlayPolicy,
  getStrategy,
  PLAY_POLICY_NAMES,
  UnknownStrategyError,
} from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { track } from '@/src/players/tracking';
import { runAiLoop } from '@/src/service/ai-loop';
import { buildPlayerView } from '@/src/service/player-view';
import { recordingStrategy } from '../support/record-decisions';
import { rolloutReference } from '../support/reference-rollout';

vi.setConfig({ testTimeout: 120_000 });

interface Rec {
  view: PlayerView;
  moves: LegalMove[];
  knowledge: PlayKnowledge;
}

function seatsOf(n: number, strategy?: string): SeatInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    seat: i,
    playerId: `p-${i}`,
    name: `P ${i}`,
    kind: 'ai' as const,
    ...(strategy === undefined ? {} : { strategy }),
  }));
}

function start(preset: PresetId, seats: SeatInfo[], seed: string) {
  return createGame({ gameId: 'v3', rules: getPreset(preset), seats, seed }).state;
}

/** Real mid-hand decisions with at least two legal cards, both decks, 3 to 6 players. */
function recordDecisions(count: number): Rec[] {
  const out: Rec[] = [];
  const presets = ['argentina-fidepo', 'spain-ludoteka'] as const;
  for (let g = 0; out.length < count && g < 100; g += 1) {
    const seats = seatsOf(3 + (g % 4));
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
      start(presets[g % 2], seats, `v3-${g}`),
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

const cardsOf = (moves: readonly LegalMove[]) => moves.map((m) => (m.move as { card: Card }).card);
const remainingOf = (view: PlayerView) => view.seats.reduce((a, s) => a + s.cardCount, 0);
const choose = (rec: Rec, moves: LegalMove[], seed: string) =>
  planPlayV3Policy.choose(rec.view, moves, deriveRng(seed), rec.knowledge);

describe('VC-2201 every legal card is scored like the reference rollout', () => {
  it('means equal the reference on the same deals (exact)', () => {
    expect(recorded.length).toBe(40);
    for (const rec of recorded) {
      const { scores, samples } = scoreCandidates(
        rec.view,
        rec.moves,
        deriveRng('ref'),
        rec.knowledge,
      );
      expect(scores.map((s) => s.move)).toEqual(rec.moves);
      expect(scores.map((s) => s.mean)).toEqual(
        rolloutReference(rec.view, rec.knowledge, samples, cardsOf(rec.moves)),
      );
    }
  });
});

describe('VC-2202 best card', () => {
  const scored = recorded.map((rec) => ({
    rec,
    means: scoreCandidates(rec.view, rec.moves, deriveRng('best'), rec.knowledge).scores.map(
      (s) => s.mean,
    ),
  }));
  const topCount = (means: number[]) => means.filter((m) => m === Math.max(...means)).length;

  it('returns the only highest-scoring card, wherever it is', () => {
    const found = scored.filter(
      ({ means }) => topCount(means) === 1 && means.indexOf(Math.max(...means)) > 0,
    );
    expect(found.length).toBeGreaterThan(0);
    for (const { rec, means } of found) {
      expect(choose(rec, rec.moves, 'best')).toBe(rec.moves[means.indexOf(Math.max(...means))]);
    }
  });

  it('two or more cards tied for highest: the first of them in the given order', () => {
    // Constant points make every card tie, whatever the order.
    for (const rec of recorded.slice(0, 10)) {
      const flat = { ...rec, knowledge: { ...rec.knowledge, points: () => 5 } };
      const reversed = [...rec.moves].reverse();
      expect(choose(flat, rec.moves, 'tie')).toBe(rec.moves[0]);
      expect(choose(flat, reversed, 'tie')).toBe(reversed[0]);
    }
    // A real partial tie: some cards tie for highest and at least one scores lower.
    const partial = scored.filter(({ means }) => topCount(means) === 2 && means.length > 2);
    expect(partial.length).toBeGreaterThan(0);
    for (const { rec, means } of partial) {
      expect(choose(rec, rec.moves, 'best')).toBe(rec.moves[means.indexOf(Math.max(...means))]);
    }
  });
});

describe('VC-2203 imagined opponents play rollout-v2', () => {
  it('where to-bid-v1 opponents would score differently, the score is the rollout-v2 one', () => {
    let differing = 0;
    for (const rec of recorded) {
      const { scores, samples } = scoreCandidates(
        rec.view,
        rec.moves,
        deriveRng('opp'),
        rec.knowledge,
      );
      const mine = new Set(rec.view.yourHand.map(cardId));
      // Deciding seat on rollout-v2, every other seat on to-bid-v1. Deals are disjoint, so a hand
      // made only of the deciding seat's cards is the deciding seat's.
      const toBidOpponents = makeRolloutStraight((c) =>
        c.hand.every((card) => mine.has(cardId(card))) ? chooseRolloutV2Card(c) : toBidRule(c),
      );
      const n = rec.view.seats.length;
      const playedIds = new Set<string>();
      for (const t of rec.knowledge.playedTricks ?? []) {
        for (const p of t.plays) playedIds.add(cardId(p.card));
      }
      for (const p of rec.view.currentTrick) playedIds.add(cardId(p.card));
      const other = toBidOpponents(rec.view, rec.knowledge, samples, cardsOf(rec.moves), {
        me: rec.view.you as number,
        players: n,
        bids: rec.view.seats.map((s) => s.bid ?? 0),
        tricksSoFar: rec.view.seats.map((s) => s.tricksWon),
        deckCards: buildDeck(rec.knowledge.deck, n),
        playedIds,
      });
      const means = scores.map((s) => s.mean);
      if (means.every((m, i) => m === other[i])) continue;
      differing += 1;
      expect(means).toEqual(rolloutReference(rec.view, rec.knowledge, samples, cardsOf(rec.moves)));
    }
    expect(differing).toBeGreaterThan(0);
  });
});

describe('VC-2204 unweighted deals', () => {
  it('uses the first K tracker.sample results, in order, and reads rng for nothing else', () => {
    for (const rec of recorded) {
      const used = deriveRng('deals');
      const { samples } = scoreCandidates(rec.view, rec.moves, used, rec.knowledge);
      const reference = deriveRng('deals');
      const tracker = track(rec.view, rec.knowledge);
      const k = rolloutBudgetV3(rec.moves.length, remainingOf(rec.view));
      const expected = Array.from({ length: k }, () => tracker.sample(reference));
      expect(samples).toEqual(expected);
      expect(used.int(0, 1_000_000)).toBe(reference.int(0, 1_000_000));
    }
  });
});

describe('VC-2205 work budget', () => {
  it('clamps below 32, passes the quotient through, clamps above 2048', () => {
    expect(ROLLOUT_WORK_V3).toBe(320_000);
    expect(rolloutBudgetV3(10, 2_000)).toBe(32); // quotient 16
    expect(rolloutBudgetV3(4, 800)).toBe(100); // quotient 100
    expect(rolloutBudgetV3(2, 2)).toBe(2048); // quotient 80000
    for (let l = 1; l <= 17; l += 1) {
      for (let r = 1; r <= 120; r += 1) {
        const q = Math.floor(ROLLOUT_WORK_V3 / (l * r));
        expect(rolloutBudgetV3(l, r)).toBe(Math.min(2048, Math.max(32, q)));
      }
    }
  });
});

describe('VC-2206 / VC-2207 forced move and missing history', () => {
  it('returns a single legal card without reading rng', () => {
    const rec = recorded[0];
    const only = [rec.moves[0]];
    expect(planPlayV3Policy.choose(rec.view, only, boom, rec.knowledge)).toBe(only[0]);
  });

  it('playedTricks = null gives the to-bid-v1 card', () => {
    for (const rec of recorded) {
      const knowledge = { ...rec.knowledge, playedTricks: null };
      expect(planPlayV3Policy.choose(rec.view, rec.moves, boom, knowledge)).toBe(
        toBidPolicy.choose(rec.view, rec.moves, boom, knowledge),
      );
    }
  });

  it('errors name the policy', () => {
    const rec = recorded[0];
    expect(() => planPlayV3Policy.choose(rec.view, [], boom, rec.knowledge)).toThrow(
      'plan-play-v3',
    );
    expect(() =>
      scoreCandidates({ ...rec.view, you: null }, rec.moves, boom, rec.knowledge),
    ).toThrow('plan-play-v3');
  });
});

describe('VC-2208 registration', () => {
  it('resolves the composite name', () => {
    expect(PLAY_POLICY_NAMES).toContain('plan-play-v3');
    expect(getPlayPolicy('plan-play-v3')).toBe(planPlayV3Policy);
    expect(getStrategy('tree-bid-v5-hybrid+plan-play-v3').name).toBe(
      'tree-bid-v5-hybrid+plan-play-v3',
    );
    expect(() => getStrategy('nope+plan-play-v3')).toThrow(UnknownStrategyError);
  });

  it('bids exactly like tree-bid-v5-hybrid', () => {
    const composite = getStrategy('tree-bid-v5-hybrid+plan-play-v3');
    const bidder = getStrategy('tree-bid-v5-hybrid');
    for (const players of [3, 4, 5, 6]) {
      let bids = 0;
      const seats = seatsOf(players);
      const strategy = recordingStrategy(randomStrategy, ({ view, moves, knowledge }) => {
        if (moves[0].move.type !== 'bid') return;
        bids += 1;
        expect(composite.choose(view, moves, deriveRng('b'), knowledge)).toBe(
          bidder.choose(view, moves, deriveRng('b'), knowledge),
        );
      });
      runAiLoop(
        start('argentina-fidepo', seats, `bids-${players}`),
        seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
      );
      expect(bids).toBeGreaterThan(0);
    }
  });
});

/** Every object key path in `value`, array indices collapsed. */
function keyPaths(value: unknown, prefix: string, out: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) keyPaths(item, `${prefix}[]`, out);
  } else if (value instanceof Map) {
    for (const item of value.values()) keyPaths(item, `${prefix}{}`, out);
  } else if (value !== null && typeof value === 'object') {
    for (const [key, item] of Object.entries(value)) {
      // Objects keyed by seat number are data, not fields.
      const path = `${prefix}.${/^\d+$/.test(key) ? '#' : key}`;
      out.add(path);
      keyPaths(item, path, out);
    }
  }
}

describe('VC-2216 no new stored or returned field', () => {
  /** Key paths of the state, events and both views after every move of one game. */
  function shape(play: string): string[] {
    const name = `tree-bid-v5-hybrid+${play}`;
    const seats = seatsOf(4, name);
    const out = new Set<string>();
    const first = start('argentina-fidepo', seats, 'vc2216');
    const result = runAiLoop(
      first,
      seats.map((s) => createAiPlayer(s.seat, s.name, getStrategy(name))),
      {
        onTransition: (_prev, transition) => {
          keyPaths(transition.state, 'state', out);
          keyPaths(transition.events, 'events', out);
          for (const s of seats) keyPaths(buildPlayerView(transition.state, s.seat), 'view', out);
          keyPaths(tableViewFor(transition.state, 'spectator'), 'table', out);
        },
      },
    );
    expect(result.state.phase).toBe('game-over');
    return [...out].sort();
  }

  it('a plan-play-v3 game has the same key sets as a plan-play-v1 game', () => {
    expect(shape('plan-play-v3')).toEqual(shape('plan-play-v1'));
  });
});
