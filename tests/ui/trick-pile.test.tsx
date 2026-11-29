import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { playRotationDeg } from '@/app/_client/seat-layout';
import { TrickPile } from '@/app/_client/trick-pile';
import { card } from './support/fixtures';

const seats = [
  { seat: 0, name: 'Ana' },
  { seat: 1, name: 'Bot 1' },
  { seat: 2, name: 'Bot 2' },
  { seat: 3, name: 'Bot 3' },
];

describe('TrickPile (VC-1305, FR-1304)', () => {
  it('renders one card per play, each named after the player, offset toward its seat', () => {
    const plays = [
      { seat: 2, card: card('A', 'H') },
      { seat: 3, card: card('3', 'C') },
      { seat: 0, card: card('10', 'S') },
      { seat: 1, card: card('K', 'D') },
    ];
    const { container } = render(
      <TrickPile plays={plays} seats={seats} you={0} deck="french-52" />,
    );
    const cards = container.querySelectorAll<HTMLElement>('[data-part="pile-card"]');
    expect(cards).toHaveLength(4);
    expect([...cards].map((c) => c.getAttribute('aria-label'))).toEqual([
      COPY.playAria('Bot 2', 'As de corazones'),
      COPY.playAria('Bot 3', '3 de tréboles'),
      COPY.playAria('Ana', '10 de picas'),
      COPY.playAria('Bot 1', 'Rey de diamantes'),
    ]);
    for (const name of ['Ana', 'Bot 1', 'Bot 2', 'Bot 3'])
      expect(screen.getByRole('img', { name: new RegExp(name) })).toBeTruthy();
    // 4 seats, human 0: seat 1 left, seat 2 top, seat 3 right, human bottom.
    expect([...cards].map((c) => c.getAttribute('data-slot'))).toEqual([
      'top',
      'right',
      'bottom',
      'left',
    ]);
    expect(cards[2]?.style.getPropertyValue('--rot')).toBe(`${playRotationDeg(0)}deg`);
    expect(screen.queryByRole('img', { name: COPY.currentTrickLabel })).toBeNull();
  });

  it('shows a placeholder named Baza actual when the trick is empty', () => {
    const { container } = render(<TrickPile plays={[]} seats={seats} you={0} deck="french-52" />);
    expect(screen.getByRole('img', { name: COPY.currentTrickLabel })).toBeTruthy();
    expect(container.querySelectorAll('[data-part="pile-card"]')).toHaveLength(0);
  });
});
