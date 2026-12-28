// to-bid-v1 and composite strategy names (spec 17 FR-1710..1713, FR-1730, FR-1731; VC-1710..1713,
// VC-1730, VC-1731).
import { describe, expect, it } from 'vitest';
import { parseCard, type Card } from '@/src/domain/cards';
import { FRENCH_52, SPANISH_40 } from '@/src/domain/decks';
import { getPreset } from '@/src/domain/presets';
import type { PresetId } from '@/src/domain/rules';
import type { GameState, LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy, Player } from '@/src/players/player';
import { chooseToBidCard, toBidPolicy } from '@/src/players/policies/to-bid';
import {
  PLAY_POLICY_NAMES,
  STRATEGY_NAMES,
  UnknownStrategyError,
  createPlayers,
  getPlayPolicy,
  getStrategy,
} from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { parseRunArgs } from '@/scripts/datagen/args';
import { makeStubKnowledge } from '../support/play-knowledge';
import { recordingStrategy } from '../support/record-decisions';

const card = (id: string, deck = FRENCH_52): Card => parseCard(id, deck);

const rng: Rng = { int: () => 0, shuffle: <T>(items: readonly T[]) => [...items] };

function view(
  hand: string[],
  bid: number,
  tricksWon: number,
  trick: [number, string][],
): PlayerView {
  return {
    gameId: 'g',
    handIndex: 0,
    you: 0,
    yourHand: hand.map((id) => card(id)),
    trumpCard: null,
    seats: [0, 1, 2].map((seat) => ({
      seat,
      name: `s${seat}`,
      kind: 'ai' as const,
      cardCount: hand.length,
      bid: seat === 0 ? bid : null,
      tricksWon: seat === 0 ? tricksWon : 0,
    })),
    currentTrick: trick.map(([seat, id]) => ({ seat, card: card(id) })),
  } as unknown as PlayerView;
}

const plays = (...ids: string[]): LegalMove[] =>
  ids.map((id) => ({ id: `play:${id}`, move: { type: 'play', seat: 0, card: card(id) } }));

function pick(v: PlayerView, moves: LegalMove[]): string {
  const m = toBidPolicy.choose(v, moves, rng, makeStubKnowledge()).move;
  if (m.type !== 'play') throw new Error('not a play');
  return `${m.card.rank}${m.card.suit}`;
}

describe('VC-1730 worked examples', () => {
  it('following, bid not met: beats the table with the weakest winner (AH)', () => {
    expect(pick(view(['QH', 'AH', '3S'], 1, 0, [[1, 'KH']]), plays('QH', 'AH'))).toBe('AH');
  });
  it('following, bid met: loses with the strongest non-winner (QH)', () => {
    expect(pick(view(['QH', 'JH', '3S'], 1, 1, [[1, 'KH']]), plays('QH', 'JH'))).toBe('QH');
  });
  it('void in hearts, no trump, bid met: strongest non-winner (3S)', () => {
    expect(pick(view(['3S', '2S'], 1, 1, [[1, 'KH']]), plays('3S', '2S'))).toBe('3S');
  });
  it('leading with bid not met: the strongest card (AS)', () => {
    expect(pick(view(['AS', '2D'], 1, 0, []), plays('AS', '2D'))).toBe('AS');
  });
  it('pure helper works from plain arguments, ties go to the first card', () => {
    expect(chooseToBidCard([card('2D'), card('2C')], [], null, FRENCH_52, 1, 1).suit).toBe('D');
    const trump = chooseToBidCard(
      [card('3H'), card('2S')],
      [{ seat: 1, card: card('KH') }],
      'S',
      FRENCH_52,
      1,
      0,
    );
    expect(`${trump.rank}${trump.suit}`).toBe('2S');
  });
});

describe('VC-1710..1712 registry', () => {
  it('names and constants', () => {
    expect(PLAY_POLICY_NAMES).toEqual([
      'to-bid-v1',
      'plan-play-v1',
      'plan-play-v2',
      'plan-play-v3',
      'plan-play-v1-explore',
      'split-play-v1',
      'single-play-v1',
    ]);
    expect(STRATEGY_NAMES).toEqual([
      'random',
      'baseline-v1',
      'baseline-v1-tobid',
      'tree-bid-v1',
      'tree-bid-v1-explore',
      'tree-bid-v2',
      'tree-bid-v2-explore',
      'tree-bid-v3',
      'tree-bid-v3-explore',
      'tree-bid-v4',
      'tree-bid-v5',
      'tree-bid-v5-hybrid',
    ]);
    expect(getStrategy('random')).toBe(randomStrategy);
    expect(getStrategy('random')).toBe(getStrategy('random'));
    expect(getPlayPolicy('to-bid-v1')).toBe(toBidPolicy);
    expect(getStrategy('tree-bid-v1+to-bid-v1')).toBe(getStrategy('tree-bid-v1+to-bid-v1'));
    expect(() => getPlayPolicy('nope')).toThrow(UnknownStrategyError);
  });

  it('VC-1711 invalid composite names throw UnknownStrategyError containing the name', () => {
    for (const name of [
      'nope+to-bid-v1',
      'tree-bid-v1+nope',
      'a+b+c',
      '+to-bid-v1',
      'tree-bid-v1+',
    ]) {
      expect(() => getStrategy(name), name).toThrow(UnknownStrategyError);
      expect(() => getStrategy(name), name).toThrow(name);
      const seats: SeatInfo[] = [{ seat: 0, playerId: 'p', name: 'p', kind: 'ai', strategy: name }];
      expect(() => createPlayers(seats), name).toThrow(UnknownStrategyError);
    }
  });

  it('VC-1712 datagen accepts a composite name (since the v3 retraining change) and rejects bad halves', () => {
    const base = [
      '--run-id',
      'x',
      '--preset',
      'argentina-fidepo',
      '--players',
      '3',
      '--games',
      '1',
    ];
    expect(
      parseRunArgs([...base, '--strategies', 'tree-bid-v1+to-bid-v1,random,random']).strategies,
    ).toEqual(['tree-bid-v1+to-bid-v1', 'random', 'random']);
    expect(() => parseRunArgs([...base, '--strategies', 'tree-bid-v1+nope,random,random'])).toThrow(
      /unknown strategy "tree-bid-v1\+nope"/,
    );
  });

  it('VC-1710 composite: bid decisions go to the bid strategy, others to the policy, same rng', () => {
    const composite = getStrategy('baseline-v1-tobid+to-bid-v1');
    expect(composite.name).toBe('baseline-v1-tobid+to-bid-v1');
    const calls: string[] = [];
    const spyRng: Rng = {
      int: (a) => {
        calls.push('int');
        return a;
      },
      shuffle: <T>(items: readonly T[]) => [...items],
    };
    const k = makeStubKnowledge();
    const v = view(['AH', '2S'], 1, 0, []);
    const bids: LegalMove[] = [0, 1, 2].map((t) => ({
      id: `bid:${t}`,
      move: { type: 'bid', seat: 0, tricks: t },
    }));
    const bidStrategy = getStrategy('baseline-v1-tobid');
    const a = composite.choose(v, bids, spyRng, k);
    expect(calls).toEqual(['int']);
    expect(a).toEqual(bidStrategy.choose(v, bids, { ...spyRng, int: (x) => x }, k));
    const moves = plays('AH', '2S');
    expect(composite.choose(v, moves, spyRng, k)).toEqual(toBidPolicy.choose(v, moves, spyRng, k));
    expect(calls).toEqual(['int']);
    expect(() => composite.choose(v, moves, spyRng)).toThrow(/PlayKnowledge/);
  });
});

function seatsOf(n: number, strategy: string): SeatInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
    strategy,
  }));
}

function start(preset: PresetId, seats: SeatInfo[], seed: string): GameState {
  return createGame({ gameId: 'g', rules: getPreset(preset), seats, seed }).state;
}

/** Plays a game with every seat using `strategy`; returns the chosen move ids in order. */
function playGame(
  preset: PresetId,
  n: number,
  seed: string,
  strategy: AIStrategy,
  after?: (d: Parameters<Parameters<typeof recordingStrategy>[1]>[0]) => void,
): { ids: string[]; state: GameState } {
  const ids: string[] = [];
  const seats = seatsOf(n, strategy.name);
  const wrapped = recordingStrategy(strategy, (d) => {
    ids.push(d.chosen.id);
    after?.(d);
  });
  const players: Player[] = seats.map((s) => createAiPlayer(s.seat, s.name, wrapped));
  const result = runAiLoop(start(preset, seats, seed), players);
  return { ids, state: result.state };
}

describe('VC-1731 to-bid-v1 equals the to-bid strategies on french-52', () => {
  for (const name of ['baseline-v1-tobid', 'tree-bid-v1']) {
    for (const n of [3, 4, 5, 6]) {
      it(`${name}, ${n} players, 200 games`, () => {
        let compared = 0;
        for (let i = 0; i < 200; i++) {
          const g = playGame(
            'argentina-fidepo',
            n,
            `vc1731-${name}-${n}-${i}`,
            getStrategy(name),
            (d) => {
              if (d.moves[0].move.type !== 'play') return;
              const mine = toBidPolicy.choose(d.view, d.moves, rng, d.knowledge!);
              expect(mine.id).toBe(d.chosen.id);
              compared++;
            },
          );
          expect(g.state.phase).toBe('game-over');
        }
        expect(compared).toBeGreaterThan(0);
      }, 300_000);
    }
  }

  it('spanish-40: never throws and always returns a legal move (random+to-bid-v1)', () => {
    for (const n of [3, 4]) {
      for (let i = 0; i < 200; i++) {
        let seen = 0;
        const g = playGame(
          'spain-ludoteka',
          n,
          `vc1731-es-${n}-${i}`,
          getStrategy('random+to-bid-v1'),
          (d) => {
            if (d.moves[0].move.type === 'play') seen++;
            expect(d.moves.map((m) => m.id)).toContain(d.chosen.id);
            expect(d.knowledge?.deck).toEqual(SPANISH_40);
          },
        );
        expect(seen).toBeGreaterThan(0);
        expect(g.state.phase).toBe('game-over');
      }
    }
  }, 300_000);
});

describe('VC-1713 composite plays identically to the plain strategy', () => {
  for (const name of ['tree-bid-v1', 'baseline-v1-tobid']) {
    for (const n of [3, 4, 5, 6]) {
      it(`${name} vs ${name}+to-bid-v1, ${n} players, 200 games`, () => {
        for (let i = 0; i < 200; i++) {
          const seed = `vc1713-${name}-${n}-${i}`;
          const plain = playGame('argentina-fidepo', n, seed, getStrategy(name));
          const comp = playGame('argentina-fidepo', n, seed, getStrategy(`${name}+to-bid-v1`));
          expect(comp.ids).toEqual(plain.ids);
        }
      }, 300_000);
    }
  }
});
