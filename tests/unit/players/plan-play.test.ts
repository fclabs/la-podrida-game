// plan-play-v1 (spec 17 FR-1740..1745, FR-1714, FR-1712; VC-1740..VC-1746, VC-1714, VC-1710/1712).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cardId, type Card } from '@/src/domain/cards';
import type { DeckDefinition } from '@/src/domain/decks';
import { getPreset } from '@/src/domain/presets';
import type {
  Decision,
  GameState,
  LegalMove,
  PlayerView,
  PlayKnowledge,
  Rng,
  SeatInfo,
  TrickPlay,
} from '@/src/domain/types';
import { createGame, legalMoves } from '@/src/engine/engine';
import { deriveRng } from '@/src/engine/rng';
import { trickWinner } from '@/src/engine/trick';
import { createAiPlayer } from '@/src/players/ai-player';
import type { Player } from '@/src/players/player';
import {
  ROLLOUT_WORK,
  planPlayPolicy,
  rolloutBudget,
  scoreCandidates,
  scoreCandidatesWith,
} from '@/src/players/policies/plan-play';
import { chooseToBidCard, toBidPolicy } from '@/src/players/policies/to-bid';
import { PLAY_POLICY_NAMES, getPlayPolicy, getStrategy } from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { buildPlayerView } from '@/src/service/player-view';
import { makeStubKnowledge } from '../support/play-knowledge';
import { recordingStrategy } from '../support/record-decisions';

// --- A toy 12-card deck: two suits, six ranks, 3 players x 4 cards, no stock -------------------
const TOY: DeckDefinition = {
  id: 'french-52', // the id is only a label here: the suits and ranks below are the toy deck
  suits: ['S', 'H'],
  ranksHighToLow: ['6', '5', '4', '3', '2', '1'],
  removeRanksForPlayers: {},
};
const T = (id: string): Card => ({ suit: id[0], rank: id[1] });
const play = (seat: number, id: string): TrickPlay => ({ seat, card: T(id) });

function toyLegal(cards: readonly Card[], plays: readonly TrickPlay[]): Card[] {
  if (plays.length === 0) return [...cards];
  const follow = cards.filter((c) => c.suit === plays[0].card.suit);
  return follow.length > 0 ? follow : [...cards];
}
const toyKnowledge = (): PlayKnowledge =>
  makeStubKnowledge({
    deck: TOY,
    playedTricks: [
      { winner: 0, plays: [play(0, 'S6'), play(1, 'S2'), play(2, 'S1')] },
      { winner: 0, plays: [play(0, 'S5'), play(1, 'S4'), play(2, 'H2')] },
    ],
    legalPlays: toyLegal,
    trickWinner: (plays) => trickWinner(plays, null, TOY),
  });

/** Seat 0 leads trick 3 holding H4 and S3, bid 2 with 2 tricks won; seats 1, 2 hold H1,H3,H5,H6. */
function toyView(): PlayerView {
  return {
    gameId: 'g',
    version: 1,
    phase: 'playing',
    you: 0,
    seats: [
      { seat: 0, bid: 2, tricksWon: 2 },
      { seat: 1, bid: 3, tricksWon: 0 },
      { seat: 2, bid: 1, tricksWon: 0 },
    ].map((s) => ({ ...s, name: `P${s.seat}`, kind: 'ai' as const, cardCount: 2 })),
    handIndex: 0,
    handPlan: [4],
    dealer: 2,
    toAct: 0,
    trumpCard: null,
    trumpCardInDealerHand: false,
    yourHand: [T('H4'), T('S3')],
    currentTrick: [],
    lastTrick: null,
  } as unknown as PlayerView;
}
const toMoves = (cards: readonly Card[]): LegalMove[] =>
  cards.map((card, i) => ({ id: `play:${i}`, move: { type: 'play', seat: 0, card } }) as LegalMove);

/** An rng that always takes the first option and keeps the order: a single fixed deal. */
const firstRng: Rng = { int: (min) => min, shuffle: <U>(items: readonly U[]) => [...items] };

describe('VC-1740 picks the card that makes the bid', () => {
  it('toy position: to-bid-v1 misses in every deal, the other card makes it in every deal', () => {
    const view = toyView();
    const kn = toyKnowledge();
    const moves = toMoves(view.yourHand);
    // to-bid-v1: bid met (2 of 2), so it leads the weakest card S3, which wins the trick: 3 tricks.
    expect(toBidPolicy.choose(view, moves, firstRng, kn)).toBe(moves[1]);
    const { scores, samples } = scoreCandidates(view, moves, deriveRng('toy'), kn);
    expect(scores.map((s) => s.mean)).toEqual([12, 0]); // every sample scores 12 / 0 (points are 0 or 12)
    const splits = new Set(
      samples.map((d) => [...(d.hands.get(1) as Card[]).map(cardId)].sort().join()),
    );
    expect(splits.size).toBe(6); // all 6 consistent deals (2 of 4 hearts to seat 1) were sampled
    expect(planPlayPolicy.choose(view, moves, deriveRng('toy'), kn)).toBe(moves[0]);
    expect(getPlayPolicy('plan-play-v1')).toBe(planPlayPolicy);
  });
});

// --- Recorded real decisions ---------------------------------------------------------------------
interface Rec {
  view: PlayerView;
  moves: LegalMove[];
  knowledge: PlayKnowledge;
}

/** Real mid-hand decisions with at least two legal moves and a non-empty history. */
function recordDecisions(count: number): Rec[] {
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
      gameId: `pp-${g}`,
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: `pp-${g}`,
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
const recorded = recordDecisions(200);

/** Reference rollout over given samples, written independently of the policy (VC-1740, VC-1746). */
function reference(
  rec: Rec,
  deals: readonly { hands: Map<number, Card[]> }[],
  rule = chooseToBidCard,
) {
  const { view, knowledge: kn } = rec;
  const me = view.you as number;
  const n = view.seats.length;
  return rec.moves.map((m) => {
    const card = (m.move as { card: Card }).card;
    let total = 0;
    for (const deal of deals) {
      const hands = view.seats.map((s) =>
        s.seat === me ? [...view.yourHand] : [...(deal.hands.get(s.seat) as Card[])],
      );
      const tricks = view.seats.map((s) => s.tricksWon);
      const bids = view.seats.map((s) => s.bid ?? 0);
      let table: TrickPlay[] = [...view.currentTrick];
      let next = me;
      let first = true;
      while (hands[me].length > 0) {
        while (table.length < n) {
          const seat = next;
          const legal = kn.legalPlays(hands[seat], table);
          const c =
            first && seat === me
              ? card
              : rule(legal, table, kn.trumpSuit, kn.deck, bids[seat], tricks[seat]);
          if (first && seat === me) first = false;
          hands[seat].splice(
            hands[seat].findIndex((x) => cardId(x) === cardId(c)),
            1,
          );
          table.push({ seat, card: c });
          next = (seat + 1) % n;
        }
        const w = kn.trickWinner(table);
        tricks[w] += 1;
        table = [];
        next = w;
      }
      total += kn.points(bids[me], tricks[me]);
    }
    return total / deals.length;
  });
}

describe('VC-1740 recorded decisions', () => {
  it('uses the same samples for every candidate; the move is the first top-scoring one', () => {
    expect(recorded.length).toBe(200);
    for (const rec of recorded) {
      const { scores, samples } = scoreCandidates(
        rec.view,
        rec.moves,
        deriveRng('r'),
        rec.knowledge,
      );
      const remaining = rec.view.seats.reduce((a, s) => a + s.cardCount, 0);
      expect(samples.length).toBe(rolloutBudget(rec.moves.length, remaining));
      expect(reference(rec, samples)).toEqual(scores.map((s) => s.mean));
      const top = Math.max(...scores.map((s) => s.mean));
      const first = scores.find((s) => s.mean === top)!.move;
      expect(planPlayPolicy.choose(rec.view, rec.moves, deriveRng('r'), rec.knowledge)).toBe(first);
      expect(rec.moves).toContain(first);
    }
  });

  it('tricks won so far in the view equal the playedTricks winners', () => {
    for (const rec of recorded) {
      const counts = rec.view.seats.map(() => 0);
      for (const t of rec.knowledge.playedTricks!) counts[t.winner] += 1;
      expect(rec.view.seats.map((s) => s.tricksWon)).toEqual(counts);
    }
  });
});

describe('VC-1741 budget and forbidden APIs', () => {
  it('K = clamp(floor(ROLLOUT_WORK / (L x R)), 8, 128)', () => {
    expect(ROLLOUT_WORK).toBe(600);
    const clamp = (l: number, r: number) =>
      Math.min(128, Math.max(8, Math.floor(ROLLOUT_WORK / (l * r))));
    for (const [l, r] of [
      [2, 30],
      [3, 30],
      [8, 48],
      [2, 2],
    ]) {
      expect(rolloutBudget(l, r)).toBe(clamp(l, r));
    }
    expect([
      rolloutBudget(2, 30),
      rolloutBudget(3, 30),
      rolloutBudget(8, 48),
      rolloutBudget(2, 2),
    ]).toEqual([10, 8, 8, 128]);
  });

  it('the policy and tracker read no clock and no Math.random', () => {
    for (const f of [
      'src/players/policies/plan-play.ts',
      'src/players/tracking/track.ts',
      'src/players/tracking/sample.ts',
      'src/players/tracking/index.ts',
    ]) {
      expect(readFileSync(f, 'utf8'), f).not.toMatch(/Date|performance\.now|Math\.random/);
    }
  });
});

describe('VC-1742, VC-1743, VC-1714', () => {
  it('same inputs twice give the same move; rng is read only inside sample', () => {
    for (const rec of recorded.slice(0, 15)) {
      const a = planPlayPolicy.choose(rec.view, rec.moves, deriveRng('s'), rec.knowledge);
      const b = planPlayPolicy.choose(rec.view, rec.moves, deriveRng('s'), rec.knowledge);
      expect(a).toBe(b);
      const inner = deriveRng('s');
      const stacks: string[] = [];
      const spy: Rng = {
        int: (x, y) => {
          stacks.push(new Error().stack ?? '');
          return inner.int(x, y);
        },
        shuffle: (items) => {
          stacks.push(new Error().stack ?? '');
          return inner.shuffle(items);
        },
      };
      planPlayPolicy.choose(rec.view, rec.moves, spy, rec.knowledge);
      expect(stacks.length).toBeGreaterThan(0);
      for (const stack of stacks) {
        const frames = stack.split('\n').slice(2); // skip the message line and the spy frame
        expect(frames[0]).toMatch(/tracking\/sample\.ts/);
        expect(frames.some((f) => /tracking\/track\.ts/.test(f) && /sample/.test(f))).toBe(true);
      }
    }
  });

  it('playedTricks null: exactly the to-bid-v1 move, rng untouched', () => {
    const boom: Rng = {
      int: () => {
        throw new Error('rng used');
      },
      shuffle: () => {
        throw new Error('rng used');
      },
    };
    for (const rec of recorded) {
      const kn = { ...rec.knowledge, playedTricks: null };
      expect(planPlayPolicy.choose(rec.view, rec.moves, boom, kn)).toBe(
        toBidPolicy.choose(rec.view, rec.moves, boom, kn),
      );
    }
  });

  it('a single legal move is returned without reading rng', () => {
    const boom: Rng = {
      int: () => {
        throw new Error('rng used');
      },
      shuffle: () => {
        throw new Error('rng used');
      },
    };
    const rec = recorded[0];
    const only = [rec.moves[0]];
    expect(planPlayPolicy.choose(rec.view, only, boom, rec.knowledge)).toBe(only[0]);
    expect(
      planPlayPolicy.choose(rec.view, only, boom, { ...rec.knowledge, playedTricks: null }),
    ).toBe(only[0]);
  });
});

describe('VC-1745 only injected functions; hidden hands do not matter', () => {
  it('replacing legalPlays or trickWinner changes the scores and the stubs are called', () => {
    const view = toyView();
    const moves = toMoves(view.yourHand);
    const base = toyKnowledge();
    const real = scoreCandidates(view, moves, deriveRng('t'), base).scores.map((s) => s.mean);
    let legalCalls = 0;
    let winnerCalls = 0;
    const stubbed = {
      ...base,
      legalPlays: (cards: readonly Card[], plays: readonly TrickPlay[]) => {
        legalCalls += 1;
        return base.legalPlays(cards, plays);
      },
      trickWinner: (plays: readonly TrickPlay[]) => {
        winnerCalls += 1;
        return base.trickWinner(plays);
      },
    };
    expect(scoreCandidates(view, moves, deriveRng('t'), stubbed).scores.map((s) => s.mean)).toEqual(
      real,
    );
    expect(legalCalls).toBeGreaterThan(0);
    expect(winnerCalls).toBeGreaterThan(0);
    const firstWins = { ...base, trickWinner: (plays: readonly TrickPlay[]) => plays[0].seat };
    expect(
      scoreCandidates(view, moves, deriveRng('t'), firstWins).scores.map((s) => s.mean),
    ).not.toEqual(real);
    const anyCard = { ...base, legalPlays: (cards: readonly Card[]) => cards.slice(-1) };
    expect(
      scoreCandidates(view, moves, deriveRng('t'), anyCard).scores.map((s) => s.mean),
    ).not.toEqual(real);
  });

  it('two states differing only in an opponent hidden hand give identical views and moves', () => {
    const seats: SeatInfo[] = [0, 1, 2].map((i) => ({
      seat: i,
      playerId: `p${i}`,
      name: `P${i}`,
      kind: 'ai' as const,
    }));
    let checked = 0;
    for (let g = 0; g < 30 && checked < 5; g += 1) {
      const state = createGame({
        gameId: 'h',
        rules: getPreset('argentina-fidepo'),
        seats,
        seed: `hid-${g}`,
      }).state;
      let ctx: Parameters<Player['requestDecision']>[0] | null = null;
      const ai = createAiPlayer(1, 'P1', randomStrategy);
      const stopper: Player = {
        seat: 0,
        name: 'P0',
        kind: 'ai',
        requestDecision(c): Decision {
          if (
            c.knowledge?.playedTricks?.length &&
            c.legalMoves.length >= 2 &&
            c.legalMoves[0].move.type === 'play'
          ) {
            ctx = c;
            return { type: 'await' };
          }
          return randomStrategyDecision(c);
        },
      };
      const players = [stopper, ai, createAiPlayer(2, 'P2', randomStrategy)];
      const stopped = runAiLoop(state, players).state;
      if (ctx === null) continue;
      const hand = stopped.hand!;
      const [a, b] = [1, 2];
      if (hand.hands[a].length !== hand.hands[b].length) continue;
      const swapped: GameState = structuredClone(stopped);
      swapped.hand!.hands[a] = stopped.hand!.hands[b];
      swapped.hand!.hands[b] = stopped.hand!.hands[a];
      const v1 = buildPlayerView(stopped, 0);
      const v2 = buildPlayerView(swapped, 0);
      expect(v2).toEqual(v1);
      const first = ctx as unknown as { knowledge: PlayKnowledge; legalMoves: LegalMove[] };
      const m1 = planPlayPolicy.choose(v1, legalMoves(stopped, 0), deriveRng('z'), first.knowledge);
      const m2 = planPlayPolicy.choose(v2, legalMoves(swapped, 0), deriveRng('z'), first.knowledge);
      expect(m2).toEqual(m1);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(0);
  });
});

function randomStrategyDecision(c: Parameters<Player['requestDecision']>[0]): Decision {
  const move = randomStrategy.choose(c.view, c.legalMoves, c.rng, c.knowledge);
  return { type: 'move', moveId: move.id };
}

describe('VC-1746 the rollout rule is the real to-bid rule', () => {
  it('real rule matches a hand-computed deal; an always-lowest stub changes recorded scores', () => {
    // Fixed deal (firstRng): seat 1 holds H6,H5 and seat 2 holds H3,H1. Hand computation:
    //  H4 first: seat 1 (bid 3) beats it with H5, seat 2 plays H1; seat 1 then leads H6 and wins,
    //  seat 0 (void in H) plays S3: seat 0 takes 0 more tricks -> 2 = bid -> 12.
    //  S3 first: nobody can beat it -> seat 0 wins, then H4 loses to H6 -> 3 tricks -> 0.
    const view = toyView();
    const moves = toMoves(view.yourHand);
    const kn = toyKnowledge();
    const r = scoreCandidates(view, moves, firstRng, kn);
    expect(r.samples[0].hands.get(1)!.map(cardId)).toEqual(['6H', '5H']);
    expect(r.samples[0].hands.get(2)!.map(cardId)).toEqual(['3H', '1H']);
    expect(r.scores.map((s) => s.mean)).toEqual([12, 0]);

    const lowest = (cards: readonly Card[]) =>
      cards.reduce((a, b) =>
        TOY.ranksHighToLow.indexOf(b.rank) > TOY.ranksHighToLow.indexOf(a.rank) ? b : a,
      );
    let changed = 0;
    for (const rec of recorded) {
      const real = scoreCandidates(rec.view, rec.moves, deriveRng('q'), rec.knowledge).scores.map(
        (s) => s.mean,
      );
      const stub = scoreCandidatesWith(
        rec.view,
        rec.moves,
        deriveRng('q'),
        rec.knowledge,
        (cards) =>
          cards.reduce((a, b) =>
            rec.knowledge.deck.ranksHighToLow.indexOf(b.rank) >
            rec.knowledge.deck.ranksHighToLow.indexOf(a.rank)
              ? b
              : a,
          ),
      ).scores.map((s) => s.mean);
      if (JSON.stringify(real) !== JSON.stringify(stub)) changed += 1;
    }
    expect(changed).toBeGreaterThan(0);
    expect(lowest([T('S3'), T('H4')])).toEqual(T('S3'));
  });
});

describe('VC-1712 final, VC-1710 with plan-play-v1', () => {
  it('PLAY_POLICY_NAMES and the composite split bids from plays', () => {
    expect(PLAY_POLICY_NAMES).toEqual([
      'to-bid-v1',
      'plan-play-v1',
      'plan-play-v2',
      'plan-play-v3',
      'plan-play-v1-explore',
      'split-play-v1',
      'single-play-v1',
    ]);
    const composite = getStrategy('tree-bid-v1+plan-play-v1');
    expect(composite.name).toBe('tree-bid-v1+plan-play-v1');
    const treeBid = getStrategy('tree-bid-v1');
    const seats: SeatInfo[] = [0, 1, 2].map((i) => ({
      seat: i,
      playerId: `p${i}`,
      name: `P${i}`,
      kind: 'ai' as const,
    }));
    const state = createGame({
      gameId: 'c',
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: 'comp',
    }).state;
    let bids = 0;
    let plays = 0;
    const wrapped = recordingStrategy(composite, ({ view, moves, knowledge, chosen }, rng) => {
      void rng;
      if (moves[0].move.type === 'bid') {
        bids += 1;
        expect(chosen).toBe(treeBid.choose(view, moves, deriveRng('b'), knowledge));
      } else if (moves[0].move.type === 'play') {
        plays += 1;
        expect(moves).toContain(chosen);
        if (moves.length === 1) expect(chosen).toBe(moves[0]);
      }
    });
    const result = runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, wrapped)),
    );
    expect(result.state.phase).toBe('game-over');
    expect(bids).toBeGreaterThan(0);
    expect(plays).toBeGreaterThan(0);
  });
});
