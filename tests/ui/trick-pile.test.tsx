import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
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
    expect(cards[2]?.style.getPropertyValue('--rot')).toBe('');
    expect(screen.queryByRole('img', { name: COPY.currentTrickLabel })).toBeNull();
  });

  it('VC-1503: an empty trick has the hidden heading and no card, spot or role img', () => {
    const { container } = render(<TrickPile plays={[]} seats={seats} you={0} deck="french-52" />);
    expect(screen.getByText(COPY.currentTrickLabel)).toBeTruthy();
    expect(screen.queryAllByRole('img')).toHaveLength(0);
    expect(container.querySelectorAll('[data-part="pile-card"]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-part="seat-drop"]')).toHaveLength(0);
    expect(container.querySelector('[data-part="pile-empty"]')).toBeNull();
  });

  it('VC-1501: each play sits in the drop spot of its own seat, none in another', () => {
    const plays = [
      { seat: 2, card: card('A', 'H') },
      { seat: 3, card: card('3', 'C') },
      { seat: 0, card: card('10', 'S') },
    ];
    const { container } = render(
      <TrickPile plays={plays} seats={seats} you={0} deck="french-52" />,
    );
    const spots = container.querySelectorAll<HTMLElement>('[data-part="seat-drop"]');
    expect(spots).toHaveLength(3);
    expect(container.querySelectorAll('[data-part="pile-card"]')).toHaveLength(3);
    for (const spot of spots) {
      const inside = spot.querySelectorAll<HTMLElement>('[data-part="pile-card"]');
      expect(inside).toHaveLength(1);
      expect(inside[0]?.getAttribute('data-play-seat')).toBe(spot.getAttribute('data-drop-seat'));
    }
    expect([...spots].map((s) => s.getAttribute('data-drop-seat'))).toEqual(['2', '3', '0']);
  });

  it('VC-1502: a full 6-seat trick fills 6 distinct spots with one play each', () => {
    const six = Array.from({ length: 6 }, (_, seat) => ({ seat, name: `P${seat}` }));
    const plays = six.map(({ seat }) => ({ seat, card: card('2', 'S') }));
    const { container } = render(<TrickPile plays={plays} seats={six} you={0} deck="french-52" />);
    const spots = [...container.querySelectorAll<HTMLElement>('[data-part="seat-drop"]')];
    expect(spots).toHaveLength(6);
    expect(new Set(spots.map((s) => s.getAttribute('data-drop-seat'))).size).toBe(6);
    expect(new Set(spots.map((s) => s.getAttribute('data-slot'))).size).toBe(6);
    for (const spot of spots)
      expect(spot.querySelectorAll('[data-part="pile-card"]')).toHaveLength(1);
  });
});

describe('TrickPile single line', () => {
  it('keeps plays in order of play and names only the winner under its card', () => {
    const plays = [
      { seat: 2, card: card('A', 'H') },
      { seat: 3, card: card('3', 'C') },
      { seat: 0, card: card('10', 'S') },
    ];
    const { container } = render(
      <TrickPile plays={plays} seats={seats} you={0} deck="french-52" leader={3} />,
    );
    const spots = [...container.querySelectorAll('[data-part="seat-drop"]')];
    expect(spots.map((s) => s.getAttribute('data-drop-seat'))).toEqual(['2', '3', '0']);
    const names = container.querySelectorAll('[data-part="winner-name"]');
    expect(names).toHaveLength(1);
    expect(names[0]?.textContent).toBe('Bot 3');
    expect(spots[1]?.contains(names[0] ?? null)).toBe(true);
  });
});
