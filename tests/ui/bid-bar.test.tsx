// VC-1318, VC-1319, VC-1320, VC-1321 (FR-1320-FR-1323, FR-1333).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BidBar } from '@/app/_client/bid-bar';
import { GamePage } from '@/app/_client/game-page';
import { makeInProcessApi } from './support/in-process-api';
import { makeUpdate } from './support/fixtures';
import { armLoad, bid, flush, play } from './support/moves';
import { renderWithDeps, resetClientState } from './support/render';

const noop = () => {};
const bar = (legal: number[], over: Partial<Parameters<typeof BidBar>[0]> = {}) =>
  render(
    <BidBar legalMoves={legal.map(bid)} handSize={3} disabled={false} onBid={noop} {...over} />,
  );

describe('bid bar numbers (VC-1318)', () => {
  it('2 is struck through, disabled and named "2, prohibido", with no explanation', () => {
    const { container } = bar([0, 1, 3]);
    const forbidden = screen.getByRole('button', { name: '2, prohibido' }) as HTMLButtonElement;
    expect(forbidden.disabled).toBe(true);
    expect(forbidden.textContent).toBe('2');
    expect(forbidden.className).toMatch(/forbidden/);
    expect(screen.queryByText(/Prohibido pedir|No disponible/)).toBeNull();
    expect(
      ['0', '1', '3'].map(
        (n) => (screen.getByRole('button', { name: n }) as HTMLButtonElement).disabled,
      ),
    ).toEqual([false, false, false]);
    expect(container.querySelectorAll('button')).toHaveLength(4);
  });

  it('clicking a legal number sends its move id', () => {
    const onBid = vi.fn();
    bar([0, 1, 3], { onBid });
    fireEvent.click(screen.getByRole('button', { name: '3' }));
    expect(onBid).toHaveBeenCalledWith('bid:3');
  });
});

describe('no bid bar without a legal bid (VC-1319)', () => {
  it.each([[[]], [[play('2', 'S')]]])(
    'renders nothing for %j with a non-empty hand',
    (legalMoves) => {
      const { container } = render(
        <BidBar legalMoves={legalMoves} handSize={3} disabled={false} onBid={noop} />,
      );
      expect(container.innerHTML).toBe('');
    },
  );
});

describe('button levels (VC-1320, VC-1321)', () => {
  beforeEach(() => {
    resetClientState();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const biddingUpdate = () =>
    makeUpdate({ view: { phase: 'bidding', toAct: 0 }, legalMoves: [bid(0), bid(2), bid(3)] });

  async function open(update = biddingUpdate()) {
    const api = makeInProcessApi();
    armLoad(api, update);
    renderWithDeps(<GamePage id="game-1" />, { api });
    await flush();
    return api;
  }

  it('VC-1320: bid buttons are primary', async () => {
    await open();
    for (const n of ['0', '2', '3']) {
      expect(screen.getByRole('button', { name: n }).className).toContain('btn-primary');
    }
  });

  it('VC-1321: while a move is in flight every primary button is disabled with the disabled class', async () => {
    const api = await open();
    api.failNext('hang', { method: 'POST' });
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    await flush();
    const primary = [...document.querySelectorAll<HTMLButtonElement>('.btn-primary')];
    expect(primary.length).toBeGreaterThanOrEqual(3);
    for (const b of primary) {
      expect(b.disabled).toBe(true);
      expect(b.className).toContain('btn-disabled');
    }
    await act(async () => {});
  });

  it('idle primary bid buttons are enabled and not marked disabled', async () => {
    await open();
    const b = screen.getByRole('button', { name: '2' }) as HTMLButtonElement;
    expect(b.disabled).toBe(false);
    expect(b.className).not.toContain('btn-disabled');
  });
});
