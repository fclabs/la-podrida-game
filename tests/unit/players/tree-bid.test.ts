// tree-bid-v1 (spec 15 FR-1551, FR-1552, FR-1554, FR-1555; VC-1551, VC-1552, VC-1553 tree part,
// VC-1558 tree half, smoke version of VC-1556).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCard } from '@/src/domain/cards';
import { FRENCH_52 } from '@/src/domain/decks';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { checkInvariants } from '@/src/engine/invariants';
import type { BidInput } from '@/src/players/features/bid-features';
import { createAiPlayer } from '@/src/players/ai-player';
import {
  parseBidTreeModel,
  walkTree,
  type BidTreeModel,
} from '@/src/players/models/bid-tree-model';
import type { AIStrategy, Player } from '@/src/players/player';
import { UnsupportedDeckError, baselineToBidStrategy } from '@/src/players/strategies/baseline';
import { createTreeBidStrategy } from '@/src/players/strategies/tree-bid';
import { runAiLoop } from '@/src/service/ai-loop';
import { createLedger } from '@/tests/sim/ledger';

const smoke = parseBidTreeModel(
  JSON.parse(readFileSync('tests/fixtures/smoke/bid-tree-smoke.json', 'utf8')),
);
const treeBid = createTreeBidStrategy(smoke);

/** A model whose tree is one leaf: `pred` is `value`, whatever the features. */
function constantModel(value: number, calibration: Record<string, number> = {}): BidTreeModel {
  return {
    ...smoke,
    tree: { feature: [-2], threshold: [-2], left: [-1], right: [-1], value: [value] },
    calibration,
  };
}

function spyRng(): Rng & { calls: number } {
  return {
    calls: 0,
    int(this: { calls: number }) {
      this.calls++;
      return 0;
    },
    shuffle<T>(items: readonly T[]) {
      this.calls++;
      return [...items];
    },
  } as Rng & { calls: number };
}

const bidMoves = (tricks: number[]): LegalMove[] =>
  tricks.map((t) => ({ id: `bid:${t}`, move: { type: 'bid', seat: 0, tricks: t } }));

/** A bidding `PlayerView` built from a `BidInput` (the fixture rows). */
function viewOf(input: BidInput): PlayerView {
  return {
    gameId: 'g',
    handIndex: 0,
    you: input.seat,
    dealer: input.dealer,
    yourHand: input.your_hand.map((id) => parseCard(id, FRENCH_52)),
    trumpCard: input.trump_card === null ? null : parseCard(input.trump_card, FRENCH_52),
    seats: input.bids_so_far.map((bid, seat) => ({
      seat,
      name: `s${seat}`,
      kind: 'ai',
      cardCount: input.cards_dealt,
      bid,
      tricksWon: 0,
    })),
    currentTrick: [],
  } as unknown as PlayerView;
}

/** Legal bids for the seat: `0..D`, minus the dealer's forbidden value. */
function legalBidTricks(input: BidInput, features: number[]): number[] {
  const forbidden = features[13];
  const out: number[] = [];
  for (let t = 0; t <= input.cards_dealt; t++) if (t !== forbidden) out.push(t);
  return out;
}

/** The argmin of |tricks - target|, written independently of the strategy; ties go higher. */
function expectedBid(tricks: number[], target: number): number {
  const sorted = [...tricks].sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || b - a);
  return sorted[0];
}

describe('VC-1551 tree-bid-v1 bids from the tree', () => {
  const rows = (
    JSON.parse(readFileSync('tests/fixtures/bid-features.json', 'utf8')) as {
      rows: { input: BidInput; features: number[] }[];
    }
  ).rows;

  it('equals the argmin of |tricks - clamp(pred + calibration)| on 200 recorded 5-player views', () => {
    for (const { input, features } of rows) {
      const rng = spyRng();
      const pred = walkTree(smoke.tree, features);
      const offset = smoke.calibration[String(input.cards_dealt)] ?? 0;
      const target = Math.min(Math.max(pred + offset, 0), input.cards_dealt);
      const legal = legalBidTricks(input, features);
      const move = treeBid.choose(viewOf(input), bidMoves(legal), rng);
      expect(move.id).toBe(`bid:${expectedBid(legal, target)}`);
      expect(rng.calls).toBe(0);
    }
  });

  it('has the name tree-bid-v1 and uses 0.0 when a cards_dealt has no calibration entry', () => {
    expect(treeBid.name).toBe('tree-bid-v1');
    const input: BidInput = {
      n_players: 3,
      cards_dealt: 5,
      dealer: 0,
      seat: 1,
      trump_card: null,
      your_hand: ['AS', 'KS', 'AH', '2D', '3D'],
      bids_so_far: [null, null, null],
    };
    const strategy = createTreeBidStrategy(constantModel(1.6, {}));
    expect(strategy.choose(viewOf(input), bidMoves([0, 1, 2, 3, 4, 5]), spyRng()).id).toBe('bid:2');
    const shifted = createTreeBidStrategy(
      constantModel(1.6, { [String(input.cards_dealt)]: -0.2 }),
    );
    expect(shifted.choose(viewOf(input), bidMoves([0, 1, 2, 3, 4, 5]), spyRng()).id).toBe('bid:1');
  });

  it('clamps the target to 0..cardsDealt', () => {
    const input: BidInput = {
      ...rows[0].input,
      cards_dealt: 1,
      your_hand: [rows[0].input.your_hand[0]],
      bids_so_far: rows[0].input.bids_so_far.map(() => null),
    };
    const view = viewOf(input);
    expect(
      createTreeBidStrategy(constantModel(9)).choose(view, bidMoves([0, 1]), spyRng()).id,
    ).toBe('bid:1');
    expect(
      createTreeBidStrategy(constantModel(-4)).choose(view, bidMoves([0, 1]), spyRng()).id,
    ).toBe('bid:0');
  });
});

describe('VC-1552 / FR-1554 forbidden dealer bid', () => {
  const base: BidInput = {
    n_players: 3,
    cards_dealt: 5,
    dealer: 2,
    seat: 2,
    trump_card: '5C',
    your_hand: ['AS', 'KS', 'AH', '2D', '3D'],
    // previous bids sum to D - 2 = 3, so the dealer's forbidden bid is 2
    bids_so_far: [1, 2, null],
  };
  const legal = bidMoves([0, 1, 3, 4, 5]);

  it('preferred 2 (forbidden) gives the nearest legal bid, the higher one on the tie', () => {
    const move = createTreeBidStrategy(constantModel(2)).choose(viewOf(base), legal, spyRng());
    expect(legal).toContainEqual(move);
    expect(move.id).toBe('bid:3');
  });

  it('prefers the nearer side when there is no tie', () => {
    expect(createTreeBidStrategy(constantModel(1.6)).choose(viewOf(base), legal, spyRng()).id).toBe(
      'bid:1',
    );
    expect(createTreeBidStrategy(constantModel(2.4)).choose(viewOf(base), legal, spyRng()).id).toBe(
      'bid:3',
    );
  });
});

describe('VC-1553 UnsupportedDeckError (tree-bid-v1)', () => {
  const spanish = {
    ...viewOf({
      n_players: 2,
      cards_dealt: 2,
      dealer: 0,
      seat: 0,
      trump_card: null,
      your_hand: ['AS', '2S'],
      bids_so_far: [null, null],
    }),
    yourHand: [{ suit: 'O', rank: 'R' }, parseCard('AS', FRENCH_52)],
  } as PlayerView;

  it('throws naming the card for a bid and for a play', () => {
    expect(() => treeBid.choose(spanish, bidMoves([0, 1, 2]), spyRng())).toThrow(
      UnsupportedDeckError,
    );
    expect(() => treeBid.choose(spanish, bidMoves([0, 1, 2]), spyRng())).toThrow(/RO/);
    const play: LegalMove[] = [
      { id: 'play:AS', move: { type: 'play', seat: 0, card: parseCard('AS', FRENCH_52) } },
    ];
    expect(() => treeBid.choose(spanish, play, spyRng())).toThrow(/RO/);
  });
});

/** Seats of an `n`-player all-AI game. */
function seatsOf(n: number): SeatInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
    strategy: 'tree-bid-v1',
  }));
}

describe('VC-1558 tree half and the smoke version of VC-1556', () => {
  function playRecording(
    n: number,
    seed: string,
    strategy: AIStrategy,
    onChoose?: (view: PlayerView, moves: LegalMove[], chosen: LegalMove) => void,
  ) {
    const seats = seatsOf(n);
    const start = createGame({ gameId: 'sim', rules: getPreset('argentina-fidepo'), seats, seed });
    const ledger = createLedger();
    ledger.openHand(start.state);
    const recording: AIStrategy = {
      name: strategy.name,
      choose(view, moves, rng) {
        const chosen = strategy.choose(view, moves, rng);
        onChoose?.(view, moves, chosen);
        return chosen;
      },
    };
    const players: Player[] = seats.map((s) => createAiPlayer(s.seat, s.name, recording));
    const result = runAiLoop(start.state, players, {
      onTransition: (_prev, transition) => {
        ledger.onTransition(transition);
      },
    });
    const problems = checkInvariants(result.state);
    if (problems.length > 0) throw new Error(`${seed}: ${problems.join('; ')}`);
    expect(result.state.phase).toBe('game-over');
  }

  it('plays like baseline-v1-tobid on 1,000 recorded playing views', () => {
    let compared = 0;
    for (let i = 0; compared < 1000; i++) {
      playRecording(5, `tree-play-${i}`, treeBid, (view, moves, chosen) => {
        if (moves[0].move.type === 'bid' || compared >= 1000) return;
        compared++;
        expect(baselineToBidStrategy.choose(view, moves, spyRng()).id).toBe(chosen.id);
      });
    }
    expect(compared).toBe(1000);
  }, 60_000);

  it('five tree-bid-v1 seats finish 20 games per player count 3..6 (smoke model)', () => {
    for (let n = 3; n <= 6; n++) {
      for (let i = 0; i < 20; i++) playRecording(n, `tree-${n}-${i}`, treeBid);
    }
  }, 120_000);
});
