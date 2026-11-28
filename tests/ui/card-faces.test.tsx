// @vitest-environment jsdom
// Card faces and backs (spec 13 FR-1310..FR-1315): VC-1311..VC-1314.
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CardBack } from '@/app/_client/card-back';
import { CardView } from '@/app/_client/card-view';
import { Hand } from '@/app/_client/hand';
import type { LegalMove } from '@/src/domain/types';
import { card } from './support/fixtures';

afterEach(cleanup);

const GLYPHS = /[♠♥♦♣]/;

function corners(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>('[data-part="corner"]'));
}

describe('VC-1311 rank and suit twice, names unchanged', () => {
  it('renders the pair at top-left and rotated at bottom-right', () => {
    render(<CardView card={card('A', 'S')} deck="french-52" />);
    const face = screen.getByRole('img', { name: 'As de picas' });
    const [first, second] = corners(face);
    expect(corners(face)).toHaveLength(2);
    expect(first?.textContent).toBe('A');
    expect(second?.textContent).toBe('A');
    expect(first?.querySelector('svg')).not.toBeNull();
    expect(second?.querySelector('svg')).not.toBeNull();
    expect(first?.getAttribute('aria-hidden')).toBe('true');
    expect(second?.getAttribute('aria-hidden')).toBe('true');
    expect(first?.className).not.toBe(second?.className);
  });

  it('keeps the accessible names of spec 09', () => {
    render(
      <>
        <CardView card={card('A', 'S')} deck="french-52" />
        <CardView card={card('K', 'H')} deck="french-52" />
        <CardView card={card('S', 'O')} deck="spanish-40" />
      </>,
    );
    expect(screen.getByRole('img', { name: 'As de picas' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Rey de corazones' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Sota de oros' })).toBeTruthy();
  });

  it('spanish-40 keeps its text suit word in the same chassis', () => {
    render(<CardView card={card('S', 'O')} deck="spanish-40" />);
    const face = screen.getByRole('img', { name: 'Sota de oros' });
    expect(corners(face)).toHaveLength(2);
    expect(corners(face)[0]?.textContent).toBe('10oros');
    expect(face.querySelector('svg')).toBeNull();
    expect(face.querySelector('[data-part="monogram"]')?.textContent).toBe('10');
  });
});

describe('VC-1312 court monogram, ace mark, svg suits', () => {
  it.each(['J', 'Q', 'K'])('french %s has a framed monogram beside the mark', (rank) => {
    render(<CardView card={card(rank, 'D')} deck="french-52" />);
    const face = screen.getByRole('img');
    const mono = face.querySelector('[data-part="monogram"]');
    expect(mono?.textContent).toBe(rank);
    expect(face.querySelector('[data-face="court"] [data-part="mark"] svg')).not.toBeNull();
  });

  it.each(['S', 'C', 'R'])('spanish %s has a framed monogram', (rank) => {
    render(<CardView card={card(rank, 'C')} deck="spanish-40" />);
    expect(screen.getByRole('img').querySelector('[data-part="monogram"]')).not.toBeNull();
  });

  it('an ace has one oversized mark and no monogram', () => {
    render(<CardView card={card('A', 'H')} deck="french-52" />);
    const face = screen.getByRole('img');
    expect(face.querySelector('[data-part="monogram"]')).toBeNull();
    expect(face.querySelectorAll('[data-face="ace"] [data-part="mark"]')).toHaveLength(1);
  });

  it('a number card has the pip mark and no monogram', () => {
    render(<CardView card={card('7', 'C')} deck="french-52" />);
    const face = screen.getByRole('img');
    expect(face.querySelector('[data-face="pip"] [data-part="mark"] svg')).not.toBeNull();
    expect(face.querySelector('[data-part="monogram"]')).toBeNull();
  });

  it('french suits are svg: no img element and no suit glyph text', () => {
    for (const suit of ['S', 'H', 'D', 'C']) {
      const { container, unmount } = render(<CardView card={card('K', suit)} deck="french-52" />);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('svg')).not.toBeNull();
      expect(container.textContent).not.toMatch(GLYPHS);
      unmount();
    }
  });
});

describe('VC-1313 deck fallback, legal and dimmed cards', () => {
  it('an unknown deck id renders french-52 faces', () => {
    const { container } = render(<CardView card={card('Q', 'C')} deck="bogus" />);
    expect(screen.getByRole('img', { name: 'Reina de tréboles' })).toBeTruthy();
    expect(container.querySelector('svg')).not.toBeNull();
  });

  const legal: LegalMove[] = [
    { id: 'play:2S', move: { type: 'play', seat: 0, card: card('2', 'S') } },
  ];
  const hand = (onPlay: (id: string) => void) => (
    <Hand
      cards={[card('2', 'S'), card('K', 'D')]}
      deck="french-52"
      legalMoves={legal}
      interactive
      disabled={false}
      onPlay={onPlay}
    />
  );

  it('a legal card is a clickable button, a non-legal one is dimmed and not clickable', () => {
    const onPlay = vi.fn();
    render(hand(onPlay));
    const legalCard = screen.getByRole('button', { name: '2 de picas' });
    legalCard.click();
    expect(onPlay).toHaveBeenCalledWith('play:2S');
    expect(screen.queryByRole('button', { name: 'Rey de diamantes' })).toBeNull();
    const dim = screen.getByRole('img', { name: 'Rey de diamantes' });
    expect(dim.className).toMatch(/dimmed/);
    expect(legalCard.className).not.toMatch(/dimmed/);
  });

  it('the hand keeps ul / li markup', () => {
    render(hand(() => {}));
    expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(2);
  });
});

describe('VC-1314 face-down card', () => {
  it('shows no rank or suit text', () => {
    const { container } = render(<CardBack />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('svg, img')).toBeNull();
  });
});
