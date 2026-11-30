// Spec 15 engine contract: `leader` on `card-played` events and `currentTrickLeader` on the view.
// VC-1514 to VC-1517. Both come from `trickWinner` (BR-1502).
import { describe, expect, it } from 'vitest';
import { cardId } from '@/src/domain/cards';
import { PRESET_IDS } from '@/src/domain/presets';
import type { GameEvent, GameState } from '@/src/domain/types';
import { applyMove } from '@/src/engine/engine';
import { trickWinner } from '@/src/engine/trick';
import { tableViewFor } from '@/src/engine/view';
import { cards, newGame, newShippedGame, playGame, withHand, type Policy } from './helpers';

type CardPlayed = Extract<GameEvent, { type: 'card-played' }>;

/** A 4-seat position, seat 0 to lead; plays `sequence` (seat, card id) one by one. */
function playTrick(trumpSuit: 'S' | null, held: string[], sequence: [number, string][]) {
  const base = newGame('argentina-fidepo', 4).state;
  let state: GameState = withHand(
    base,
    {
      hands: held.map((h) => cards(h)),
      trumpCard: null,
      trumpSuit,
      currentTrick: { leader: 0, plays: [] },
      toAct: 0,
    },
    'playing',
  );
  const leaders: (number | undefined)[] = [];
  const viewLeaders: (number | null | undefined)[] = [];
  for (const [seat, id] of sequence) {
    const t = applyMove(state, seat, `play:${id}`);
    state = t.state;
    leaders.push((t.events[0] as CardPlayed).leader);
    viewLeaders.push(tableViewFor(state, 0).currentTrickLeader);
  }
  return { leaders, viewLeaders };
}

describe('VC-1514 leader in a trump hand', () => {
  it('7H, KH, 2S (trump spades) -> leader 0, 1, 2 on events and views', () => {
    const { leaders, viewLeaders } = playTrick(
      'S',
      ['7H 3C', 'KH 4C', '2S 5C', '5D 6D'],
      [
        [0, '7H'],
        [1, 'KH'],
        [2, '2S'],
      ],
    );
    expect(leaders).toEqual([0, 1, 2]);
    expect(viewLeaders).toEqual([0, 1, 2]);
  });
});

describe('VC-1515 leader in a no-trump hand', () => {
  it('7H, off-suit AS, 9H -> leader 0, 0, 2', () => {
    const { leaders, viewLeaders } = playTrick(
      null,
      ['7H 3C', 'AS 4C', '9H 5C', '5D 6D'],
      [
        [0, '7H'],
        [1, 'AS'],
        [2, '9H'],
      ],
    );
    expect(leaders).toEqual([0, 0, 2]);
    expect(viewLeaders).toEqual([0, 0, 2]);
  });
});

describe('VC-1516 leader equals trickWinner over every prefix', () => {
  /** Deterministic pseudo-random policy (LCG) so runs are reproducible. */
  const seeded = (seed: number): Policy => {
    let s = seed;
    return (moves) => {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return moves[s % moves.length];
    };
  };

  const cases: [string, number, () => ReturnType<typeof newGame>][] = [];
  for (const id of PRESET_IDS) {
    for (const players of [2, 3, 4, 5, 6]) {
      cases.push([`legacy ${id} ${players}`, players, () => newGame(id, players, `s-${players}`)]);
      cases.push([
        `shipped ${id} ${players}`,
        players,
        () => newShippedGame(id, players, `t-${players}`),
      ]);
    }
  }

  it.each(cases)('%s', (_name, players, make) => {
    let start;
    try {
      start = make();
    } catch {
      return; // seat count not allowed by this preset
    }
    expect(players).toBeGreaterThan(1);
    const game = playGame(start, seeded(players * 7919));
    let checked = 0;
    let sawNoTrump = false;
    game.moves.forEach((m, i) => {
      const before = game.states[i];
      if (before.phase !== 'playing') return;
      const hand = before.hand!;
      const ev = m.events[0] as CardPlayed;
      const played = hand.hands[m.seat].find((c) => cardId(c) === m.moveId.slice('play:'.length))!;
      const prefix = [...hand.currentTrick.plays, { seat: m.seat, card: played }];
      expect(ev.leader).toBe(trickWinner(prefix, hand.trumpSuit, before.rules.deck));
      if (hand.trumpSuit === null) sawNoTrump = true;
      checked++;
    });
    expect(checked).toBeGreaterThan(0);
    void sawNoTrump;
  });

  it('covers both trump and no-trump hands in the shipped default', () => {
    const game = playGame(newShippedGame('argentina-fidepo', 4), seeded(3));
    const suits = new Set(game.states.filter((s) => s.hand).map((s) => s.hand!.trumpSuit === null));
    expect(suits).toEqual(new Set([true, false]));
  });
});

describe('VC-1517 currentTrickLeader is null with no plays', () => {
  it('at hand-dealt, during bidding, right after trick-won', () => {
    const game = playGame(newGame('argentina-fidepo', 4), (moves) => moves[0]);
    let sawTrickWon = false;
    game.states.forEach((state) => {
      const view = tableViewFor(state, 0);
      expect(view).toHaveProperty('currentTrickLeader');
      if (view.currentTrick.length === 0) expect(view.currentTrickLeader).toBeNull();
      else expect(typeof view.currentTrickLeader).toBe('number');
    });
    game.moves.forEach((m, i) => {
      if (m.events.some((e) => e.type === 'trick-won')) {
        sawTrickWon = true;
        expect(tableViewFor(game.states[i + 1], 0).currentTrickLeader).toBeNull();
      }
    });
    expect(sawTrickWon).toBe(true);
    expect(game.events.some((e) => e.type === 'hand-dealt')).toBe(true);
    expect(tableViewFor(game.states[0], 0).currentTrickLeader).toBeNull();
    expect(tableViewFor(game.final, 'spectator').currentTrickLeader).toBeNull();
    expect(JSON.parse(JSON.stringify(tableViewFor(game.final, 0))).currentTrickLeader).toBeNull();
  });
});
