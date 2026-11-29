// Motion (spec 13 FR-1360-FR-1365): VC-1339. The animation classes come from state the queue
// already produces (`highlightSeat`), never from timers, so Saltar and an empty queue clear them.
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { GamePage } from '@/app/_client/game-page';
import type { GameEvent, PlayerUpdate } from '@/src/domain/types';
import { card, makeUpdate } from './support/fixtures';
import { makeInProcessApi } from './support/in-process-api';
import { armLoad, armMove, bid, flush, play } from './support/moves';
import { renderWithDeps, resetClientState } from './support/render';

beforeEach(() => {
  resetClientState();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const seatsAfter = (cards: number, bids: (number | null)[]) =>
  ['Ana', 'Bot 1', 'Bot 2', 'Bot 3'].map((name, seat) => ({
    seat,
    name,
    kind: seat === 0 ? ('human' as const) : ('ai' as const),
    cardCount: cards,
    bid: bids[seat] ?? null,
    tricksWon: 0,
  }));
const motion = () => [...document.querySelectorAll('[data-motion]')];
const pileCards = () => [...document.querySelectorAll('[data-part="pile-card"]')];

const before = () =>
  makeUpdate({
    view: { version: 5, toAct: 0 },
    legalMoves: [play('2', 'S'), play('K', 'D')],
  });
const adopted = (events: GameEvent[]): PlayerUpdate =>
  makeUpdate({
    events,
    view: {
      version: 6,
      phase: 'bidding',
      toAct: 2,
      handIndex: 1,
      dealer: 0,
      trumpCard: card('7', 'C'),
      yourHand: [card('3', 'S'), card('4', 'D')],
      seats: seatsAfter(2, [null, 1, null, null]),
    },
    legalMoves: [bid(0), bid(1), bid(2)],
  });
const result = {
  handIndex: 0,
  cardsPerPlayer: 3,
  dealer: 3,
  trumpSuit: 'H',
  bids: [1, 0, 1, 1],
  tricks: [0, 1, 1, 1],
};
const events: GameEvent[] = [
  { type: 'card-played', seat: 0, card: card('2', 'S') },
  { type: 'card-played', seat: 1, card: card('3', 'S') },
  { type: 'trick-won', seat: 1, trickNumber: 1 },
  { type: 'hand-completed', handIndex: 0, result },
  {
    type: 'hand-dealt',
    handIndex: 1,
    dealer: 0,
    cardsPerPlayer: 2,
    trumpCard: card('7', 'C'),
    trumpCardInDealerHand: false,
  },
  { type: 'bid-made', seat: 1, tricks: 1 },
];

async function start() {
  const api = makeInProcessApi();
  armLoad(api, before());
  renderWithDeps(<GamePage id="game-1" />, { api });
  await flush();
  armMove(api, 200, adopted(events));
  fireEvent.click(screen.getByRole('button', { name: '2 de picas' }));
  await flush(); // t = 0: the human's card is played
}

describe('motion classes follow the playing event (FR-1360-FR-1362)', () => {
  it('animates only the newest pile card, from its seat slot, then the bid indicator', async () => {
    await start();
    // card-played by the human: one entering card, from the bottom slot.
    expect(pileCards()).toHaveLength(1);
    expect(pileCards()[0]?.getAttribute('data-motion')).toBe('enter');
    expect(pileCards()[0]?.getAttribute('data-slot')).toBe('bottom');
    expect(motion()).toHaveLength(1);

    await flush(600); // seat 1 plays: only its card animates, the first one no longer does
    expect(pileCards().map((c) => c.getAttribute('data-motion'))).toEqual([null, 'enter']);
    expect(pileCards()[1]?.getAttribute('data-slot')).toBe('left');
    expect(motion()).toHaveLength(1);

    await flush(600); // trick-won: the pile is empty and nothing animates (FR-1361)
    expect(pileCards()).toHaveLength(0);
    expect(document.querySelector('[data-part="pile-empty"]')).not.toBeNull();
    expect(motion()).toHaveLength(0);

    await flush(1200); // hand-completed -> hand-dealt
    await flush(1200);
    expect(motion()).toHaveLength(0);

    await flush(600); // bid-made by seat 1: its indicator pops
    const pop = motion();
    expect(pop).toHaveLength(1);
    expect(pop[0]?.getAttribute('data-part')).toBe('indicator');
    expect(pop[0]?.closest('[data-seat]')?.getAttribute('data-seat')).toBe('1');

    await flush(600); // queue empty: no animation class anywhere
    expect(motion()).toHaveLength(0);
  });
});

describe('VC-1339: Saltar and trick-won', () => {
  it('after Saltar no element has an animation class and the adopted view is shown', async () => {
    await start();
    expect(motion().length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: COPY.skip }));
    await flush();
    expect(motion()).toHaveLength(0);
    expect(
      document.querySelectorAll('[data-motion],[class*="entering"],[class*="pop"]'),
    ).toHaveLength(0);
    expect(screen.queryByRole('button', { name: COPY.skip })).toBeNull();
    expect(screen.getByRole('group', { name: COPY.bidPrompt })).toBeTruthy();
  });
});
