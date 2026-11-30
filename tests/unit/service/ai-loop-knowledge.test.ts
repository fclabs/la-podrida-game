// PlayKnowledge channel (spec 17 FR-1701..1703; VC-1702..VC-1704).
import { describe, expect, it } from 'vitest';
import { cardId, type Card } from '@/src/domain/cards';
import { getPreset } from '@/src/domain/presets';
import type {
  DecisionContext,
  GameState,
  LegalMove,
  PlayerView,
  PlayKnowledge,
  Rng,
  SeatInfo,
} from '@/src/domain/types';
import { aiRng, applyMove, createGame, legalMoves } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { createHumanPlayer } from '@/src/players/human-player';
import type { AIStrategy, Player } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { makeStubKnowledge } from '../support/play-knowledge';

function seatsFor(kinds: SeatInfo['kind'][]): SeatInfo[] {
  return kinds.map((kind, i) => ({ seat: i, playerId: `p-${i}`, name: `P ${i}`, kind }));
}

function startGame(kinds: SeatInfo['kind'][], seed = 'knowledge-seed'): GameState {
  return createGame({
    gameId: 'k',
    rules: getPreset('argentina-fidepo'),
    seats: seatsFor(kinds),
    seed,
  }).state;
}

/** An AI player whose strategy records every context it is asked about, then plays randomly. */
function recordingAi(seat: number, ctxs: DecisionContext[]): Player {
  const ai = createAiPlayer(seat, `P ${seat}`, randomStrategy);
  return {
    ...ai,
    requestDecision: (ctx) => {
      ctxs.push(ctx);
      return ai.requestDecision(ctx);
    },
  };
}

/** The same player, but it answers `await` after being asked (the loop stops at the first decision). */
function awaiting(player: Player): Player {
  return {
    ...player,
    requestDecision: (ctx) => {
      player.requestDecision(ctx);
      return { type: 'await' };
    },
  };
}

/** Every card id appearing in `value` as `{suit, rank}` objects (via JSON). */
function cardIdsIn(json: string): Set<string> {
  const ids = new Set<string>();
  JSON.parse(json, (_k, v: unknown) => {
    if (v && typeof v === 'object' && 'suit' in v && 'rank' in v) ids.add(cardId(v as Card));
    return v;
  });
  return ids;
}

describe('VC-1702 knowledge is built for AI seats only', () => {
  it('one human and two AI seats: AI contexts carry every §7.1 field, the human none', () => {
    const state = startGame(['human', 'ai', 'ai']);
    const ctxs: DecisionContext[] = [];
    const humanCtxs: DecisionContext[] = [];
    const human = createHumanPlayer(0, 'P 0');
    const players: Player[] = [
      {
        ...human,
        requestDecision: (ctx) => {
          humanCtxs.push(ctx);
          return human.requestDecision(ctx);
        },
      },
      recordingAi(1, ctxs),
      recordingAi(2, ctxs),
    ];
    // Drive until the human is to act, playing the human's first legal move each time.
    let current = state;
    for (let i = 0; i < 40 && current.phase !== 'game-over'; i += 1) {
      current = runAiLoop(current, players).state;
      const m = legalMoves(current, 0);
      if (m.length === 0) break;
      current = applyMove(current, 0, m[0].id).state;
    }
    expect(ctxs.length).toBeGreaterThan(20);
    expect(humanCtxs.length).toBeGreaterThan(0);
    for (const ctx of humanCtxs) expect(ctx.knowledge).toBeUndefined();
    const rules = getPreset('argentina-fidepo');
    for (const ctx of ctxs) {
      const k = ctx.knowledge as PlayKnowledge;
      expect(k).toBeDefined();
      expect(Object.keys(k).sort()).toEqual(
        [
          'deck',
          'legalPlays',
          'playedTricks',
          'points',
          'rules',
          'trickWinner',
          'trumpSuit',
        ].sort(),
      );
      expect(k.deck).toEqual(rules.deck);
      expect(k.rules).toEqual({
        mustFollowSuit: rules.play.mustFollowSuit,
        mustTrumpWhenVoid: rules.play.mustTrumpWhenVoid,
        mustOvertrump: rules.play.mustOvertrump,
        whenCannotOvertrump: rules.play.whenCannotOvertrump,
      });
      expect(Array.isArray(k.playedTricks)).toBe(true);
      expect(k.points(2, 2)).toBeGreaterThan(k.points(2, 1));
    }
  });

  it('playedTricks is a copy, or null when the hand has no history', () => {
    const base = startGame(['ai', 'ai', 'ai']);
    const seen: (PlayKnowledge | undefined)[] = [];
    const spy: Player[] = [0, 1, 2].map((s) => {
      const ai = createAiPlayer(s, `P ${s}`, randomStrategy);
      return {
        ...ai,
        requestDecision: (ctx) => {
          seen.push(ctx.knowledge);
          return ai.requestDecision(ctx);
        },
      };
    });
    const legacy: GameState = {
      ...base,
      hand: { ...(base.hand as NonNullable<GameState['hand']>), playedTricks: undefined },
    };
    delete (legacy.hand as { playedTricks?: unknown }).playedTricks;
    runAiLoop(legacy, spy.map(awaiting));
    expect(seen[0]?.playedTricks).toBeNull();

    const withHistory = base.hand as NonNullable<GameState['hand']>;
    const k0 = (() => {
      let k: PlayKnowledge | undefined;
      const p = createAiPlayer(0, 'x', randomStrategy);
      const probe: Player[] = [0, 1, 2].map((s) => ({
        ...p,
        seat: s,
        requestDecision: (ctx) => {
          k ??= ctx.knowledge;
          return p.requestDecision(ctx);
        },
      }));
      runAiLoop(base, probe.map(awaiting));
      return k as PlayKnowledge;
    })();
    expect(k0.playedTricks).toEqual(withHistory.playedTricks);
    expect(k0.playedTricks).not.toBe(withHistory.playedTricks);
  });

  it('legalPlays and trickWinner wrap the engine for the game rules', () => {
    const state = startGame(['ai', 'ai', 'ai']);
    const ctxs: DecisionContext[] = [];
    const players = [0, 1, 2].map((s) => recordingAi(s, ctxs));
    runAiLoop(state, players);
    const k = ctxs[ctxs.length - 1].knowledge as PlayKnowledge;
    const trick = [
      { seat: 0, card: { suit: 'S', rank: '5' } },
      { seat: 1, card: { suit: 'S', rank: 'K' } },
    ];
    expect(k.trickWinner(trick)).toBe(1);
    // Holding a higher spade: must follow suit and beat the table.
    const hand: Card[] = [
      { suit: 'S', rank: 'A' },
      { suit: 'S', rank: '2' },
      { suit: 'H', rank: '3' },
    ];
    const legal = k.legalPlays(hand, trick).map(cardId);
    expect(legal).toEqual(['AS', '2S']); // follow suit; argentina-fidepo does not force beating
    expect(k.legalPlays(hand, [])).toHaveLength(3);
  });
});

describe('VC-1703 knowledge holds no hand', () => {
  it('50 AI decisions: every card in the serialized knowledge is in playedTricks', () => {
    const state = startGame(['ai', 'ai', 'ai', 'ai'], 'privacy');
    const ctxs: { ctx: DecisionContext; state: GameState }[] = [];
    const players: Player[] = [0, 1, 2, 3].map((s) => {
      const ai = createAiPlayer(s, `P ${s}`, randomStrategy);
      return {
        ...ai,
        requestDecision: (ctx) => {
          ctxs.push({ ctx, state });
          return ai.requestDecision(ctx);
        },
      };
    });
    runAiLoop(state, players);
    expect(ctxs.length).toBeGreaterThanOrEqual(50);
    for (const { ctx } of ctxs) {
      const k = ctx.knowledge as PlayKnowledge;
      const inHistory = cardIdsIn(JSON.stringify(k.playedTricks));
      const all = cardIdsIn(JSON.stringify(k));
      expect(all).toEqual(inHistory);
    }
  });
});

describe('VC-1704 strategies ignore the fourth argument', () => {
  const names = ['random', 'baseline-v1', 'baseline-v1-tobid', 'tree-bid-v1'];
  for (const name of names) {
    it(`${name}: identical moves with and without knowledge over 100 decisions`, () => {
      const strategy = getStrategy(name);
      const recorded: { view: PlayerView; moves: LegalMove[]; prev: GameState; seat: number }[] =
        [];
      const pending: { view: PlayerView; moves: LegalMove[]; seat: number }[] = [];
      const players: Player[] = [0, 1, 2, 3].map((s) => {
        const ai = createAiPlayer(s, `P ${s}`, strategy);
        return {
          ...ai,
          requestDecision: (ctx) => {
            pending.push({ view: ctx.view, moves: ctx.legalMoves, seat: s });
            return ai.requestDecision(ctx);
          },
        };
      });
      runAiLoop(startGame(['ai', 'ai', 'ai', 'ai'], `eq-${name}`), players, {
        onTransition: (prev: GameState) => {
          const p = pending.shift();
          if (p !== undefined && recorded.length < 100) recorded.push({ ...p, prev });
        },
      });
      expect(recorded.length).toBe(100);
      for (const r of recorded) {
        const without = strategy.choose(r.view, r.moves, aiRng(r.prev, r.seat));
        const withK = strategy.choose(r.view, r.moves, aiRng(r.prev, r.seat), makeStubKnowledge());
        expect(withK.id).toBe(without.id);
      }
    });
  }

  it('a stub strategy receives ctx.knowledge as its fourth argument', () => {
    const received: (PlayKnowledge | undefined)[] = [];
    const stub: AIStrategy = {
      name: 'stub',
      choose: (view: PlayerView, moves: LegalMove[], rng: Rng, knowledge) => {
        received.push(knowledge);
        return randomStrategy.choose(view, moves, rng);
      },
    };
    const knowledge = makeStubKnowledge();
    const player = createAiPlayer(0, 'x', stub);
    const view = {} as PlayerView;
    const move: LegalMove = { id: 'bid:0', move: { type: 'bid', seat: 0, tricks: 0 } };
    const rng = aiRng(startGame(['ai', 'ai', 'ai']), 0);
    player.requestDecision({ view, legalMoves: [move], rng, knowledge });
    player.requestDecision({ view, legalMoves: [move], rng });
    expect(received[0]).toBe(knowledge);
    expect(received[1]).toBeUndefined();
  });
});
