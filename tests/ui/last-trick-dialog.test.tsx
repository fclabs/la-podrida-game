import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { viewToDisplay } from '@/app/_client/display';
import { LastTrickDialog } from '@/app/_client/last-trick-dialog';
import { Table } from '@/app/_client/table';
import { card, makeView } from './support/fixtures';
import { stubDialog } from './support/dialog';

const seats = [
  { seat: 0, name: 'Ana' },
  { seat: 2, name: 'Bot 2' },
  { seat: 3, name: 'Bot 3' },
];
const lastTrick = {
  winner: 2,
  plays: [
    { seat: 2, card: card('A', 'H') },
    { seat: 3, card: card('3', 'C') },
  ],
};

let dialog: ReturnType<typeof stubDialog>;
beforeEach(() => {
  dialog = stubDialog();
});
afterEach(() => dialog.restore());

describe('LastTrickDialog (VC-1307, VC-1355)', () => {
  it('has a secondary button; the last trick is not in the flow until it is clicked', () => {
    const { container } = render(
      <LastTrickDialog lastTrick={lastTrick} seats={seats} deck="french-52" />,
    );
    const button = screen.getByRole('button', { name: COPY.lastTrickLabel });
    expect(button.classList.contains('btn-secondary')).toBe(true);
    expect(container.querySelector('dialog')).toBeNull();
    expect(screen.queryByText(COPY.lastTrickWinner('Bot 2'))).toBeNull();
    expect(dialog.showModal).not.toHaveBeenCalled();
  });

  it('opens a native dialog with the winner and the plays; Cerrar closes and restores focus', () => {
    const { container } = render(
      <LastTrickDialog lastTrick={lastTrick} seats={seats} deck="french-52" />,
    );
    const button = screen.getByRole('button', { name: COPY.lastTrickLabel });
    fireEvent.click(button);

    const el = container.querySelector('dialog')!;
    expect(el).toBeTruthy();
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
    expect(dialog.showModal.mock.contexts[0]).toBe(el);
    const inside = within(el);
    expect(inside.getByText(COPY.lastTrickWinner('Bot 2'))).toBeTruthy();
    expect(inside.getByRole('img', { name: 'As de corazones' })).toBeTruthy();
    expect(inside.getByRole('img', { name: '3 de tréboles' })).toBeTruthy();
    // VC-1355: native dialog only, no element with an explicit dialog role.
    expect(container.querySelectorAll('dialog')).toHaveLength(1);
    expect(container.querySelectorAll('[role="dialog"]')).toHaveLength(0);

    const closeButton = inside.getByRole('button', { name: COPY.close });
    expect(closeButton.classList.contains('btn-tertiary')).toBe(true);
    fireEvent.click(closeButton);
    expect(dialog.close).toHaveBeenCalledTimes(1);
    expect(container.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('restores focus when the dialog closes by itself (Escape fires close)', () => {
    const { container } = render(
      <LastTrickDialog lastTrick={lastTrick} seats={seats} deck="french-52" />,
    );
    const button = screen.getByRole('button', { name: COPY.lastTrickLabel });
    fireEvent.click(button);
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent(container.querySelector('dialog')!, new Event('close'));
    expect(container.querySelector('dialog')).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});

describe('Table keeps the last trick out of the flow (VC-1300, VC-1353)', () => {
  const view = makeView({ lastTrick, dealer: 3 });
  const rendered = () =>
    render(<Table model={viewToDisplay(view)} toAct={0} deck="french-52" />).container;

  it('does not render the last trick and puts the hand region after the felt', () => {
    const container = rendered();
    expect(screen.queryByText(COPY.lastTrickWinner('Bot 2'))).toBeNull();
    expect(screen.queryByRole('button', { name: COPY.lastTrickLabel })).toBeNull();
    const felt = container.querySelector<HTMLElement>('[data-part="felt"]')!;
    const region = container.querySelector<HTMLElement>('[data-part="hand-region"]')!;
    expect(felt.contains(region)).toBe(false);
    expect(felt.compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(felt.nextElementSibling).toBe(region);
  });

  it('keeps the hand region after the felt while a last-trick dialog is open', () => {
    const { container } = render(
      <>
        <LastTrickDialog lastTrick={lastTrick} seats={seats} deck="french-52" />
        <Table model={viewToDisplay(view)} toAct={0} deck="french-52" />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: COPY.lastTrickLabel }));
    expect(container.querySelector('dialog')).toBeTruthy();
    const felt = container.querySelector<HTMLElement>('[data-part="felt"]')!;
    const region = container.querySelector<HTMLElement>('[data-part="hand-region"]')!;
    expect(felt.nextElementSibling).toBe(region);
  });

  it('puts the bid bar and the hand inside the hand region', () => {
    const { container } = render(
      <Table
        model={viewToDisplay(view)}
        toAct={0}
        deck="french-52"
        bidBar={<div data-testid="bar" />}
      />,
    );
    const region = container.querySelector<HTMLElement>('[data-part="hand-region"]')!;
    expect(within(region).getByTestId('bar')).toBeTruthy();
    expect(within(region).getAllByRole('img')).toHaveLength(3);
  });
});
