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
    expect(face.querySelector('[data-part="centre"]')?.textContent).toBe('oros');
  });
});

describe('VC-1312 centre mark, ace mark, svg suits', () => {
  function centre(face: HTMLElement): HTMLElement {
    const c = face.querySelector<HTMLElement>('[data-part="centre"]');
    if (c === null) throw new Error('no centre');
    return c;
  }

  it.each(['J', 'Q', 'K'])(
    'french %s centre holds exactly one suit mark and no rank text',
    (rank) => {
      render(<CardView card={card(rank, 'D')} deck="french-52" />);
      const face = screen.getByRole('img');
      const c = centre(face);
      expect(c.querySelectorAll('[data-part="mark"]')).toHaveLength(1);
      expect(c.querySelectorAll('svg')).toHaveLength(1);
      expect(c.textContent).toBe('');
      expect(corners(face)).toHaveLength(2);
      expect(corners(face).every((k) => k.textContent === rank)).toBe(true);
    },
  );

  it.each(['S', 'C', 'R'])(
    'spanish %s centre holds exactly one suit mark and no rank text',
    (rank) => {
      render(<CardView card={card(rank, 'C')} deck="spanish-40" />);
      const face = screen.getByRole('img');
      const c = centre(face);
      expect(c.querySelectorAll('[data-part="mark"]')).toHaveLength(1);
      expect(c.textContent).toBe('copas');
      expect(corners(face)).toHaveLength(2);
      expect(corners(face).every((k) => /^\d+copas$/.test(k.textContent ?? ''))).toBe(true);
    },
  );

  it('an ace has one oversized mark', () => {
    render(<CardView card={card('A', 'H')} deck="french-52" />);
    const face = screen.getByRole('img');
    expect(face.querySelectorAll('[data-face="ace"] [data-part="mark"]')).toHaveLength(1);
    expect(centre(face).textContent).toBe('');
  });

  it('a number card has the pip mark and no rank text in the centre', () => {
    render(<CardView card={card('7', 'C')} deck="french-52" />);
    const face = screen.getByRole('img');
    expect(face.querySelector('[data-face="pip"] [data-part="mark"] svg')).not.toBeNull();
    expect(centre(face).textContent).toBe('');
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
