import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { viewToDisplay } from '@/app/_client/display';
import { Hand } from '@/app/_client/hand';
import { Table } from '@/app/_client/table';
import { card, makeView } from './support/fixtures';

function biddingView() {
  return makeView({
    handIndex: 2,
    handPlan: [1, 2, 3, 4],
    dealer: 1,
    trumpCard: card('9', 'H'),
    seats: [
      { seat: 0, name: 'Ana', kind: 'human', cardCount: 3, bid: 1, tricksWon: 0 },
      { seat: 1, name: 'Bot 1', kind: 'ai', cardCount: 3, bid: null, tricksWon: 0 },
    ],
    yourHand: [card('2', 'S'), card('K', 'H')],
    currentTrick: [],
    lastTrick: null,
  });
}

describe('bidding board', () => {
  it('replaces the felt with names, bids, the trump and the tricks total', () => {
    const { container } = render(
      <Table model={viewToDisplay(biddingView())} toAct={1} deck="french-52" />,
    );
    expect(container.querySelector('[data-part="felt"]')).toBeNull();
    const board = container.querySelector<HTMLElement>('[data-part="bidding-summary"]')!;
    expect(within(board).getByText('Ana')).toBeTruthy();
    expect(within(board).getByText(COPY.noBid)).toBeTruthy();
    expect(within(board).getByText(COPY.trumpLabel)).toBeTruthy();
    expect(board.querySelector('[data-part="tricks-total"]')?.textContent).toContain('1/3');
    expect(board.querySelector('[data-part="hand-line"]')?.textContent).toContain('3 cartas');
    expect(within(board).getByText(/^Mazo: \d+$/)).toBeTruthy();
  });
});

describe('trump cards in hand', () => {
  it('gives the trump suit a yellow face', () => {
    render(
      <Hand
        cards={[card('2', 'S'), card('K', 'H')]}
        deck="french-52"
        legalMoves={[]}
        interactive={false}
        disabled={false}
        onPlay={() => {}}
        trumpSuit="H"
      />,
    );
    expect(screen.getByRole('img', { name: 'Rey de corazones' }).className).toMatch(/trump/);
    expect(screen.getByRole('img', { name: '2 de picas' }).className).not.toMatch(/trump/);
  });
});
