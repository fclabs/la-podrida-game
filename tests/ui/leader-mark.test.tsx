// Spec 15, iteration 4: the leader mark (VC-1508..VC-1513, VC-1522, VC-1523, VC-1525, VC-1526,
// VC-1529). The UI renders the server's `leader` / `currentTrickLeader`; it never computes it.
import { fireEvent, render, screen } from '@testing-library/react';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { applyEvent, eventDelayMs, viewToDisplay } from '@/app/_client/display';
import { GamePage } from '@/app/_client/game-page';
import { Table } from '@/app/_client/table';
import { TrickPile } from '@/app/_client/trick-pile';
import type { GameEvent } from '@/src/domain/types';
import { card, makeUpdate, makeView } from './support/fixtures';
import { makeInProcessApi } from './support/in-process-api';
import { armLoad, armMove, flush, play } from './support/moves';
import { renderWithDeps, resetClientState } from './support/render';

const seats = [
  { seat: 0, name: 'Ana' },
  { seat: 1, name: 'Bot 1' },
  { seat: 2, name: 'Bot 2' },
  { seat: 3, name: 'Bot 3' },
];
const three = [
  { seat: 1, card: card('A', 'H') },
  { seat: 2, card: card('2', 'H') },
  { seat: 3, card: card('9', 'S') },
];
const cardsOf = (c: HTMLElement) => [...c.querySelectorAll<HTMLElement>('[data-part="pile-card"]')];
const marked = (c: HTMLElement) => cardsOf(c).filter((e) => e.dataset.leader === 'true');
const tags = (c: HTMLElement) => c.querySelectorAll('[data-part="leader-tag"]');
const dimmed = (c: HTMLElement) => cardsOf(c).filter((e) => e.dataset.dimmed === 'true');
const tagCount = () => document.querySelectorAll('[data-part="leader-tag"]').length;
const leaderSeat = () =>
  document.querySelector<HTMLElement>('[data-part="pile-card"][data-leader="true"]')?.dataset
    .playSeat ?? null;

describe('TrickPile leader mark', () => {
  it('VC-1508: only the leading play has the ring, the tag and the aria suffix', () => {
    const { container } = render(
      <TrickPile plays={three} seats={seats} you={0} deck="french-52" leader={2} />,
    );
    const cards = cardsOf(container);
    expect(marked(container)).toEqual([cards[1]]);
    expect(tags(container)).toHaveLength(1);
    expect(cards[1]?.contains(tags(container)[0] as Element)).toBe(true);
    expect(tags(container)[0]?.textContent).toBe(COPY.leaderTag);
    expect(dimmed(container)).toEqual([cards[0], cards[2]]);
    expect(cards[1]?.getAttribute('aria-label')).toBe(
      `${COPY.playAria('Bot 2', '2 de corazones')}${COPY.leaderAriaSuffix}`,
    );
    expect(cards[1]?.getAttribute('aria-label')?.endsWith(', va ganando')).toBe(true);
    expect(cards[0]?.getAttribute('aria-label')).toBe(COPY.playAria('Bot 1', 'As de corazones'));
    expect(cards[2]?.getAttribute('aria-label')).toBe(COPY.playAria('Bot 3', '9 de picas'));
  });

  it('VC-1523: the mark follows the given leader even if its card is not the highest', () => {
    // The ace of hearts is the highest rank shown; the server names the 9 of spades.
    const { container } = render(
      <TrickPile plays={three} seats={seats} you={0} deck="french-52" leader={3} />,
    );
    expect(marked(container).map((e) => e.dataset.playSeat)).toEqual(['3']);
  });

  it('VC-1509: a single play is the leader and nothing is dimmed', () => {
    const { container } = render(
      <TrickPile plays={[three[0]!]} seats={seats} you={0} deck="french-52" leader={1} />,
    );
    expect(marked(container)).toHaveLength(1);
    expect(tags(container)).toHaveLength(1);
    expect(dimmed(container)).toHaveLength(0);
  });

  it('VC-1512: with no known leader nothing is ringed, tagged or dimmed', () => {
    for (const leader of [null, undefined]) {
      const { container, unmount } = render(
        <TrickPile plays={three} seats={seats} you={0} deck="french-52" leader={leader} />,
      );
      expect(marked(container)).toHaveLength(0);
      expect(tags(container)).toHaveLength(0);
      expect(dimmed(container)).toHaveLength(0);
      for (const c of cardsOf(container))
        expect(c.getAttribute('aria-label')?.endsWith(COPY.leaderAriaSuffix)).toBe(false);
      unmount();
    }
  });
});

describe('display model leader', () => {
  const target = makeView();
  const played = (seat: number, rank: string, leader?: number): GameEvent => ({
    type: 'card-played',
    seat,
    card: card(rank, 'S'),
    ...(leader === undefined ? {} : { leader }),
  });

  it('VC-1510: two card-played events move the mark from A to B', () => {
    let m = viewToDisplay(makeView());
    m = applyEvent(m, played(1, '3', 1), target);
    expect(m.leader).toBe(1);
    m = applyEvent(m, played(2, '4', 2), target);
    expect(m.leader).toBe(2);
    const { container } = render(
      <TrickPile plays={m.currentTrick} seats={seats} you={0} deck="french-52" leader={m.leader} />,
    );
    expect(marked(container).map((e) => e.dataset.playSeat)).toEqual(['2']);
    expect(tags(container)).toHaveLength(1);
  });

  it('VC-1511: trick-won clears trick and leader, sets lastTrick; delays unchanged', () => {
    let m = viewToDisplay(makeView());
    m = applyEvent(m, played(1, '3', 1), target);
    m = applyEvent(m, { type: 'trick-won', seat: 1, trickNumber: 1 }, target);
    expect(m.currentTrick).toEqual([]);
    expect(m.leader).toBeNull();
    expect(m.lastTrick?.winner).toBe(1);
    expect(eventDelayMs(played(1, '3', 1))).toBe(600);
    expect(eventDelayMs({ type: 'trick-won', seat: 1, trickNumber: 1 })).toBe(1200);
  });

  it('VC-1512: a card-played without leader gives a null leader; hand-dealt clears it', () => {
    let m = applyEvent(viewToDisplay(makeView()), played(1, '3', 1), target);
    m = applyEvent(m, played(2, '4'), target);
    expect(m.leader).toBeNull();
    m = applyEvent(
      applyEvent(m, played(3, '5', 3), target),
      {
        type: 'hand-dealt',
        handIndex: 1,
        dealer: 0,
        cardsPerPlayer: 2,
        trumpCard: card('7', 'C'),
        trumpCardInDealerHand: false,
      },
      target,
    );
    expect(m.leader).toBeNull();
  });

  it('an adopted view uses currentTrickLeader (absent or null means none)', () => {
    expect(viewToDisplay(makeView({ currentTrickLeader: 2 })).leader).toBe(2);
    expect(viewToDisplay(makeView({ currentTrickLeader: null })).leader).toBeNull();
    expect(viewToDisplay(makeView()).leader).toBeNull();
  });
});

describe('Table', () => {
  it('VC-1525: the leader card ring, the Turno badge and the seat ring all render', () => {
    const view = makeView({
      currentTrick: [
        { seat: 0, card: card('2', 'S') },
        { seat: 1, card: card('3', 'S') },
      ],
      currentTrickLeader: 1,
    });
    const model = { ...viewToDisplay(view), highlightSeat: 1 };
    const { container } = render(<Table model={model} toAct={1} deck="french-52" />);
    expect(marked(container).map((e) => e.dataset.playSeat)).toEqual(['1']);
    expect(container.querySelector('[data-seat="1"][data-highlight="true"]')).not.toBeNull();
    expect(screen.getByText(COPY.turnMarker)).toBeTruthy();
  });
});

describe('GamePage leader mark', () => {
  beforeEach(() => {
    resetClientState();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const trick = [
    { seat: 0, card: card('2', 'S') },
    { seat: 1, card: card('3', 'S') },
  ];

  it('VC-1513: a loaded view shows the mark on currentTrickLeader; absent or null shows none', async () => {
    for (const [leader, expected] of [
      [1, '1'],
      [null, null],
      [undefined, null],
    ] as const) {
      resetClientState();
      const api = makeInProcessApi();
      armLoad(
        api,
        makeUpdate({ view: { currentTrick: trick, currentTrickLeader: leader, toAct: 2 } }),
      );
      const { unmount } = renderWithDeps(<GamePage id="game-1" />, { api });
      await flush();
      expect(leaderSeat()).toBe(expected);
      expect(tagCount()).toBe(expected === null ? 0 : 1);
      unmount();
    }
  });

  it('VC-1529: events without leader show no mark while animating; the view gives it at the end and after Saltar', async () => {
    for (const skip of [false, true]) {
      resetClientState();
      const api = makeInProcessApi();
      armLoad(
        api,
        makeUpdate({
          view: { version: 5, toAct: 0 },
          legalMoves: [play('2', 'S'), play('K', 'D')],
        }),
      );
      const { unmount } = renderWithDeps(<GamePage id="game-1" />, { api });
      await flush();
      armMove(
        api,
        200,
        makeUpdate({
          events: [
            { type: 'card-played', seat: 0, card: card('2', 'S') },
            { type: 'card-played', seat: 1, card: card('3', 'S') },
          ],
          view: { version: 6, toAct: 2, currentTrick: trick, currentTrickLeader: 1 },
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: '2 de picas' }));
      await flush();
      expect(document.querySelectorAll('[data-part="pile-card"]')).toHaveLength(1);
      expect(leaderSeat()).toBeNull();
      if (skip) {
        fireEvent.click(screen.getByRole('button', { name: COPY.skip }));
        await flush();
      } else {
        await flush(600);
        expect(document.querySelectorAll('[data-part="pile-card"]')).toHaveLength(2);
        expect(leaderSeat()).toBeNull();
        expect(tagCount()).toBe(0);
        await flush(600);
      }
      expect(leaderSeat()).toBe('1');
      expect(tagCount()).toBe(1);
      unmount();
    }
  });
});

// VC-1522: contrast from the token values in app/globals.css.
describe('leader tokens (VC-1522)', () => {
  const CSS = fs.readFileSync(path.resolve(__dirname, '../../app/globals.css'), 'utf8');
  const decls = (header: string): Record<string, string> => {
    const open = CSS.indexOf('{', CSS.indexOf(header));
    const close = CSS.indexOf('}', open);
    const out: Record<string, string> = {};
    for (const m of CSS.slice(open + 1, close).matchAll(/(--[\w-]+):\s*([^;]+);/g))
      out[m[1] as string] = (m[2] as string).trim();
    return out;
  };
  const light = decls(':root {');
  const dark = { ...light, ...decls(":root[data-theme='dark']") };
  const darkSystem = { ...light, ...decls(":root:not([data-theme='light'])") };
  const lum = (hex: string): number => {
    const n = parseInt(hex.slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a: string, b: string): number => {
    const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
    return (hi + 0.05) / (lo + 0.05);
  };
  // The tag draws `--card-black` text on a `--leader` background (trick-pile.module.css).
  it.each([
    ['light', light],
    ['dark', dark],
    ['dark (system)', darkSystem],
  ])('%s: ring, inner line and tag meet their ratios', (_n, p) => {
    expect(ratio(p['--leader'] as string, p['--felt'] as string)).toBeGreaterThanOrEqual(3);
    expect(ratio(p['--leader-edge'] as string, p['--card-face'] as string)).toBeGreaterThanOrEqual(
      3,
    );
    expect(ratio(p['--card-black'] as string, p['--leader'] as string)).toBeGreaterThanOrEqual(4.5);
  });

  it('the tag css uses --leader and --card-black, and --highlight is untouched', () => {
    const css = fs.readFileSync(
      path.resolve(__dirname, '../../app/_client/trick-pile.module.css'),
      'utf8',
    );
    expect(css).toContain('background: var(--leader)');
    expect(css).toContain('color: var(--card-black)');
    expect(light['--highlight']).toBe('#ffe9a8');
    expect(dark['--highlight']).toBe('#4a3d12');
  });
});

// VC-1523 / VC-1526: source scans of app/_client.
describe('app/_client sources', () => {
  const dir = path.resolve(__dirname, '../../app/_client');
  const files = fs.readdirSync(dir).filter((f) => /\.(ts|tsx)$/.test(f));
  const read = (f: string) => fs.readFileSync(path.join(dir, f), 'utf8');

  it('VC-1523: no trickWinner, no value import from src, no rank comparison', () => {
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/trickWinner/);
      for (const m of src.matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s*['"]([^'"]+)['"]/gms)) {
        const spec = m[1] as string;
        expect(/^@\/src\/|\/src\//.test(spec), `${f}: ${spec}`).toBe(false);
      }
      expect(src, f).not.toMatch(/\.rank\s*(?:<|>|<=|>=)\s*[\w.]*\.rank/);
      expect(src, f).not.toMatch(/rankOrder|rankValue|compareRank/);
    }
  });

  it('VC-1526: the new strings live only in copy.ts', () => {
    expect(COPY.leaderTag).toBe('Va ganando');
    expect(COPY.leaderAriaSuffix).toBe(', va ganando');
    for (const f of files.filter((n) => n !== 'copy.ts')) {
      const src = read(f);
      expect(src, f).not.toMatch(/Va ganando/);
      expect(src, f).not.toMatch(/va ganando/);
    }
  });
});
