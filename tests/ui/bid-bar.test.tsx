// VC-1318, VC-1319, VC-1320, VC-1321 (FR-1320-FR-1323, FR-1333).
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BidBar } from '@/app/_client/bid-bar';
import { COPY } from '@/app/_client/copy';
import { GamePage } from '@/app/_client/game-page';
import { makeInProcessApi } from './support/in-process-api';
import { makeUpdate } from './support/fixtures';
import { armLoad, armMove, bid, flush, play } from './support/moves';
import { renderWithDeps, resetClientState } from './support/render';

const noop = () => {};
const bar = (legal: number[], over: Partial<Parameters<typeof BidBar>[0]> = {}) =>
  render(
    <BidBar
      legalMoves={legal.map(bid)}
      handSize={3}
      isDealer={false}
      disabled={false}
      onBid={noop}
      {...over}
    />,
  );

describe('bid bar numbers and forbidden hint (VC-1318)', () => {
  it('the dealer sees 2 struck through, disabled, named "2, prohibido", with the dealer note', () => {
    const { container } = bar([0, 1, 3], { isDealer: true });
    const forbidden = screen.getByRole('button', { name: '2, prohibido' }) as HTMLButtonElement;
    expect(forbidden.disabled).toBe(true);
    expect(forbidden.textContent).toBe('2');
    expect(forbidden.className).toMatch(/forbidden/);
    expect(
      screen.getByText('Prohibido pedir 2: las apuestas no pueden sumar las bazas de la mano.'),
    ).toBeTruthy();
    expect(
      ['0', '1', '3'].map(
        (n) => (screen.getByRole('button', { name: n }) as HTMLButtonElement).disabled,
      ),
    ).toEqual([false, false, false]);
    expect(container.querySelectorAll('button')).toHaveLength(4);
  });

  it('two missing numbers are listed in the note', () => {
    bar([0, 3], { isDealer: true });
    expect(
      screen.getByText('Prohibido pedir 1, 2: las apuestas no pueden sumar las bazas de la mano.'),
    ).toBeTruthy();
    expect(screen.getByRole('button', { name: '1, prohibido' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '2, prohibido' })).toBeTruthy();
  });

  it('no missing number shows no note', () => {
    const { container } = bar([0, 1, 2, 3], { isDealer: true });
    expect(screen.queryByText(/Prohibido pedir|No disponible/)).toBeNull();
    expect(container.querySelectorAll('[aria-label$="prohibido"]')).toHaveLength(0);
  });

  it('not the dealer: "No disponible: 2."', () => {
    bar([0, 1, 3]);
    expect(screen.getByText('No disponible: 2.')).toBeTruthy();
    expect(screen.queryByText(/Prohibido pedir/)).toBeNull();
    expect(screen.getByRole('button', { name: '2, prohibido' })).toBeTruthy();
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
        <BidBar
          legalMoves={legalMoves}
          handSize={3}
          isDealer={false}
          disabled={false}
          onBid={noop}
        />,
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

  it('VC-1320: bid buttons are primary, Planilla secondary, Saltar and Cerrar tertiary', async () => {
    const api = await open(
      makeUpdate({ view: { phase: 'playing', toAct: 0 }, legalMoves: [play('2', 'S')] }),
    );
    const level = (el: HTMLElement) =>
      el.className.split(/\s+/).filter((c) => c.startsWith('btn-'));
    expect(level(screen.getByRole('button', { name: COPY.scoreSheet }))).toEqual(['btn-secondary']);
    // Saltar shows while events play: a 200 move response queues its events.
    const tip = makeUpdate({
      view: { version: 8, toAct: 0 },
      legalMoves: [play('2', 'S')],
      events: [{ type: 'bid-made', seat: 1, tricks: 1 }] as never,
    });
    armMove(api, 200, tip);
    fireEvent.click(screen.getByRole('button', { name: '2 de picas' }));
    await flush();
    expect(level(screen.getByRole('button', { name: COPY.skip }))).toEqual(['btn-tertiary']);
    fireEvent.click(screen.getByRole('button', { name: COPY.scoreSheet }));
    const close = screen.getByRole('button', { name: COPY.close });
    expect(level(close)).toEqual(['btn-tertiary']);
  });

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
