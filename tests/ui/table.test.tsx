import { cleanup, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CardView } from '@/app/_client/card-view';
import { COPY } from '@/app/_client/copy';
import { applyEvent, emptyTable, viewToDisplay } from '@/app/_client/display';
import { Table } from '@/app/_client/table';
import { card, makeView } from './support/fixtures';

const handPlan = Array.from({ length: 28 }, (_, i) => (i === 2 ? 3 : 1));

function fixture() {
  return makeView({
    handIndex: 2,
    handPlan,
    dealer: 3,
    toAct: 1,
    trumpCard: card('9', 'H'),
    trumpCardInDealerHand: true,
    seats: [
      { seat: 0, name: 'Ana', kind: 'human', cardCount: 2, bid: 1, tricksWon: 1 },
      { seat: 1, name: 'Bot 1', kind: 'ai', cardCount: 2, bid: null, tricksWon: 0 },
      { seat: 2, name: 'Bot 2', kind: 'ai', cardCount: 2, bid: 0, tricksWon: 0 },
      { seat: 3, name: 'Bot 3', kind: 'ai', cardCount: 2, bid: 2, tricksWon: 0 },
    ],
    yourHand: [card('2', 'S'), card('K', 'D')],
    currentTrick: [{ seat: 0, card: card('10', 'S') }],
    lastTrick: {
      winner: 2,
      plays: [
        { seat: 2, card: card('A', 'H') },
        { seat: 3, card: card('3', 'C') },
      ],
    },
  });
}

describe('Table (VC-940, FR-925)', () => {
  it('renders every FR-925 element', () => {
    const view = fixture();
    const { container } = render(<Table model={viewToDisplay(view)} toAct={1} deck="french-52" />);

    expect(screen.getByText('Mano 3 de 28 · Basas 3/3')).toBeTruthy();
    expect(COPY.handLine(2, 28, 2, 3)).toBe('Mano 3 de 28 · Basas 2/3');

    const seat = (n: number) => container.querySelector<HTMLElement>(`[data-seat="${n}"]`)!;
    expect(within(seat(0)).getByText(`Ana ${COPY.you}`)).toBeTruthy();
    expect(within(seat(1)).queryByText(COPY.you, { exact: false })).toBeNull();
    expect(seat(0).getAttribute('aria-label')).toBe(
      `Ana ${COPY.you}, ${COPY.seatBid}: 1, ${COPY.seatTricks}: 1, ${COPY.seatCards}: 2`,
    );
    expect(seat(1).getAttribute('aria-label')).toContain(`${COPY.seatBid}: ${COPY.noBid}`);

    // Dealer marker on seat 3 only; turn marker on seat 1 only.
    expect(within(seat(3)).getByRole('img', { name: COPY.dealerMarker })).toBeTruthy();
    expect(screen.getAllByRole('img', { name: COPY.dealerMarker })).toHaveLength(1);
    expect(seat(1).getAttribute('data-turn')).toBe('true');
    expect(document.querySelectorAll('[data-turn="true"]')).toHaveLength(1);

    // Trump card, flagged as in the dealer's hand.
    expect(screen.getByText(COPY.trumpInDealerHand)).toBeTruthy();
    expect(screen.getAllByRole('img', { name: '9 de corazones' })).toHaveLength(1);

    // Current trick: each card is named after the player; the last trick is a dialog, not here.
    const current = screen.getByText(COPY.currentTrickLabel).parentElement!;
    expect(
      within(current).getByRole('img', { name: COPY.playAria('Ana', '10 de picas') }),
    ).toBeTruthy();
    expect(screen.queryByText(COPY.lastTrickWinner('Bot 2'))).toBeNull();
    expect(screen.queryByText(COPY.lastTrickLabel)).toBeNull();

    // The human's hand.
    const hand = screen.getByText(COPY.yourHandLabel).parentElement!;
    expect(
      within(hand)
        .getAllByRole('img')
        .map((e) => e.getAttribute('aria-label')),
    ).toEqual(['2 de picas', 'Rey de diamantes']);
  });

  it('omits the trump flag, the last trick and the turn marker when they do not apply', () => {
    const view = makeView({ lastTrick: null, trumpCardInDealerHand: false });
    render(<Table model={viewToDisplay(view)} toAct={null} deck="french-52" />);
    expect(screen.queryByText(COPY.trumpInDealerHand)).toBeNull();
    expect(screen.queryByText(COPY.lastTrickLabel)).toBeNull();
    expect(document.querySelector('[data-turn="true"]')).toBeNull();
  });
});

describe('Table felt (VC-1300, VC-1346)', () => {
  it('puts seats, trump and the current trick inside the felt and the hand outside it', () => {
    const { container } = render(
      <Table model={viewToDisplay(fixture())} toAct={1} deck="french-52" />,
    );
    const felt = container.querySelector<HTMLElement>('[data-part="felt"]')!;
    expect(felt).toBeTruthy();
    expect(felt.querySelectorAll('[data-seat]')).toHaveLength(4);
    expect(within(felt).getByText(COPY.trumpLabel)).toBeTruthy();
    expect(within(felt).getByText(COPY.currentTrickLabel)).toBeTruthy();
    expect(felt.querySelector('[data-part="center"] [data-part="trump"]')).toBeTruthy();
    expect(felt.querySelector('[data-part="center"] [data-part="trick-pile"]')).toBeTruthy();
    // The played card is inside its own seat's drop spot (FR-1501).
    const drop = felt.querySelector('[data-part="seat-drop"]')!;
    expect(drop.querySelector('[data-part="pile-card"]')?.getAttribute('data-play-seat')).toBe(
      drop.getAttribute('data-drop-seat'),
    );
    const hand = screen.getByText(COPY.yourHandLabel).parentElement!;
    const region = container.querySelector<HTMLElement>('[data-part="hand-region"]')!;
    expect(region.contains(hand)).toBe(true);
    expect(felt.contains(region)).toBe(false);
    expect(felt.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('gives each seat its slot: human bottom, rivals clockwise', () => {
    const { container } = render(
      <Table model={viewToDisplay(fixture())} toAct={1} deck="french-52" />,
    );
    const slots = [...container.querySelectorAll('[data-seat]')].map((e) =>
      e.getAttribute('data-slot'),
    );
    expect(slots).toEqual(['bottom', 'left', 'top', 'right']);
  });

  it('VC-1346: trump card with its label; the dealer-hand flag only when true', () => {
    const on = render(<Table model={viewToDisplay(fixture())} toAct={null} deck="french-52" />);
    expect(screen.getByText(COPY.trumpLabel)).toBeTruthy();
    expect(screen.getAllByRole('img', { name: '9 de corazones' })).toHaveLength(1);
    expect(screen.getByText(COPY.trumpInDealerHand)).toBeTruthy();
    on.unmount();
    const view = { ...fixture(), trumpCardInDealerHand: false };
    render(<Table model={viewToDisplay(view)} toAct={null} deck="french-52" />);
    expect(screen.getByText(COPY.trumpLabel)).toBeTruthy();
    expect(screen.queryByText(COPY.trumpInDealerHand)).toBeNull();
  });

  it('VC-1347: the highlighted seat has the ring and no seat shows Turno until it ends', () => {
    const model = { ...viewToDisplay(fixture()), highlightSeat: 2 };
    const { container, rerender } = render(<Table model={model} toAct={null} deck="french-52" />);
    const marked = () =>
      [...container.querySelectorAll('[data-highlight="true"]')].map((e) =>
        e.getAttribute('data-seat'),
      );
    expect(marked()).toEqual(['2']);
    expect(document.querySelector('[data-turn="true"]')).toBeNull();
    rerender(<Table model={{ ...model, highlightSeat: null }} toAct={2} deck="french-52" />);
    expect(marked()).toEqual([]);
    const turn = document.querySelector('[data-turn="true"]')!;
    expect(turn.getAttribute('data-seat')).toBe('2');
  });
});

describe('CardView (VC-944, render part)', () => {
  it('is a button with the accessible name when it has onClick', () => {
    render(<CardView card={card('10', 'S')} deck="french-52" onClick={() => {}} />);
    expect(screen.getByRole('button', { name: '10 de picas' })).toBeTruthy();
  });

  it('is a non-interactive element with the name otherwise; spanish names follow the deck', () => {
    render(<CardView card={card('R', 'C')} deck="spanish-40" />);
    expect(screen.getByRole('img', { name: 'Rey de copas' })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Sin triunfo (VC-1462, FR-1452)', () => {
  const noTrump = () => screen.queryByText(COPY.noTrump);
  const trump = () => screen.queryByText(COPY.trumpLabel);

  it('shows Sin triunfo and no trump card for a dealt hand with null trump', () => {
    const view = makeView({ trumpCard: null, trumpCardInDealerHand: false });
    render(<Table model={viewToDisplay(view)} toAct={0} deck="french-52" />);
    expect(COPY.noTrump).toBe('Sin triunfo');
    expect(noTrump()).toBeTruthy();
    expect(trump()).toBeNull();
    expect(screen.queryByRole('img', { name: '9 de corazones' })).toBeNull();
  });

  it('shows Triunfo and no Sin triunfo with a trump card', () => {
    render(<Table model={viewToDisplay(makeView())} toAct={0} deck="french-52" />);
    expect(trump()).toBeTruthy();
    expect(noTrump()).toBeNull();
  });

  it('shows neither before the first deal', () => {
    const view = makeView({ trumpCard: null });
    render(<Table model={emptyTable(view)} toAct={null} deck="french-52" />);
    expect(trump()).toBeNull();
    expect(noTrump()).toBeNull();
  });

  it('shows neither at game over (view phase and game-over event)', () => {
    const over = makeView({ phase: 'game-over', trumpCard: null, toAct: null });
    const { unmount } = render(<Table model={viewToDisplay(over)} toAct={null} deck="french-52" />);
    expect(viewToDisplay(over).over).toBe(true);
    expect(trump()).toBeNull();
    expect(noTrump()).toBeNull();
    unmount();

    const playing = makeView({ trumpCard: null });
    const model = applyEvent(viewToDisplay(playing), { type: 'game-over' } as never, over);
    expect(model.over).toBe(true);
    render(<Table model={model} toAct={null} deck="french-52" />);
    expect(noTrump()).toBeNull();
  });
});

describe('Rules text (VC-1461, FR-1451)', () => {
  it('describes the new sequence, no-trump max hands and free void play, and none of the old rules', () => {
    const text = COPY.rulesParagraphs.join(' ');
    expect(text).toContain('tres manos con el máximo de cartas');
    expect(text).toContain('sin triunfo');
    expect(text).toContain('la carta que quieras, triunfo o no');
    for (const gone of [
      'baja desde el máximo hasta 5',
      'manos de 4 cartas',
      'tenés que jugar un triunfo',
      'si no tenés, jugás triunfo',
    ])
      expect(text).not.toContain(gone);
  });
});

describe('Table trump slot and widths (VC-1505, VC-1507)', () => {
  const html = () =>
    render(<Table model={viewToDisplay(fixture())} toAct={1} deck="french-52" />).container
      .innerHTML;

  it('VC-1505: the DOM of the same state is identical at two widths', () => {
    const original = window.innerWidth;
    try {
      window.innerWidth = 1280;
      const wide = html();
      cleanup();
      window.innerWidth = 375;
      const narrow = html();
      expect(narrow).toBe(wide);
    } finally {
      window.innerWidth = original;
    }
  });

  it('VC-1507: the trump slot shows the label and the dealer-hand flag together', () => {
    const { container } = render(
      <Table model={viewToDisplay(fixture())} toAct={null} deck="french-52" />,
    );
    const slot = container.querySelector<HTMLElement>('[data-part="trump"]')!;
    expect(within(slot).getByText(COPY.trumpLabel)).toBeTruthy();
    expect(within(slot).getByText(COPY.trumpInDealerHand)).toBeTruthy();
    expect(container.querySelector('[data-part="center"]')?.getAttribute('data-has-trump')).toBe(
      'true',
    );
  });

  it('VC-1507: with no trump card and no dealt hand there is no slot and no gap element', () => {
    const view = { ...fixture(), trumpCard: null, trumpCardInDealerHand: false };
    const model = { ...viewToDisplay(view), dealt: false };
    const { container } = render(<Table model={model} toAct={null} deck="french-52" />);
    expect(container.querySelector('[data-part="trump"]')).toBeNull();
    expect(container.querySelector('[data-part="center"]')?.hasAttribute('data-has-trump')).toBe(
      false,
    );
    const center = container.querySelector('[data-part="center"]')!;
    expect(center.children).toHaveLength(1);
    expect(center.firstElementChild?.getAttribute('data-part')).toBe('trick-pile');
  });
});
