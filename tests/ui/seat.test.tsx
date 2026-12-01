import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { Seat } from '@/app/_client/seat';
import type { SeatSlot } from '@/app/_client/seat-layout';

const base = {
  seat: 0,
  name: 'Fede',
  isYou: true,
  slot: 'bottom' as SeatSlot,
  cardCount: 12,
  bid: 3 as number | null,
  tricksWon: 0,
  isDealer: false,
  isTurn: false,
  highlighted: false,
};

function renderSeat(over: Partial<typeof base> = {}) {
  const { container } = render(
    <ul>
      <Seat {...base} {...over} />
    </ul>,
  );
  return container.querySelector<HTMLElement>('[data-seat]')!;
}

describe('Seat indicator result', () => {
  const result = (el: HTMLElement) =>
    el.querySelector('[data-part="indicator"]')?.getAttribute('data-result');

  it('is neutral until play starts, then met (green) or unmet (yellow)', () => {
    expect(result(renderSeat({ bid: 1, tricksWon: 1 }))).toBe('none');
  });

  it('marks met when won equals bid, unmet otherwise, during play', () => {
    const { container } = render(
      <ul>
        <Seat {...base} bid={2} tricksWon={2} playing />
        <Seat {...base} seat={1} bid={2} tricksWon={1} playing />
      </ul>,
    );
    const marks = [...container.querySelectorAll('[data-part="indicator"]')].map((e) =>
      e.getAttribute('data-result'),
    );
    expect(marks).toEqual(['met', 'unmet']);
  });
});

describe('Seat (VC-1304)', () => {
  it('shows tricksWon / bid and the accessible name', () => {
    const el = renderSeat({ bid: 12, tricksWon: 1 });
    expect(screen.getByText('1 / 12')).toBeTruthy();
    expect(el.getAttribute('aria-label')).toBe('Fede (vos), Pedido: 12, Bazas: 1, Cartas: 12');
  });

  it('shows 0 / — before a bid', () => {
    const el = renderSeat({ bid: null });
    expect(screen.getByText(`0 / ${COPY.noBid}`)).toBeTruthy();
    expect(el.getAttribute('aria-label')).toBe(
      `Fede (vos), Pedido: ${COPY.noBid}, Bazas: 0, Cartas: 12`,
    );
  });

  it('name matches the spec example and appends Repartidor / Turno', () => {
    expect(renderSeat().getAttribute('aria-label')).toBe(
      'Fede (vos), Pedido: 3, Bazas: 0, Cartas: 12',
    );
  });

  it('appends Repartidor and Turno and shows their badges', () => {
    const el = renderSeat({ isDealer: true, isTurn: true });
    expect(el.getAttribute('aria-label')).toBe(
      'Fede (vos), Pedido: 3, Bazas: 0, Cartas: 12, Repartidor, Turno',
    );
    expect(screen.getByRole('img', { name: COPY.dealerMarker }).textContent).toBe('R');
    expect(document.querySelector('[data-turn="true"]')).not.toBeNull();
  });

  it('rivals have no (vos); the avatar is the first letter, the slot is exposed', () => {
    const el = renderSeat({ isYou: false, name: 'ximena', seat: 4, slot: 'right' });
    expect(el.getAttribute('aria-label')).toBe('ximena, Pedido: 3, Bazas: 0, Cartas: 12');
    expect(el.getAttribute('data-slot')).toBe('right');
    expect(el.querySelector('[data-avatar]')?.textContent).toBe('X');
    expect(el.querySelector('[data-avatar]')?.getAttribute('data-avatar')).toBe('4');
  });

  it('keeps the face-down card drawing when it holds no cards', () => {
    expect(
      renderSeat({ cardCount: 0 }).querySelector('[data-part="stack"] span[aria-hidden]'),
    ).not.toBeNull();
  });
});
