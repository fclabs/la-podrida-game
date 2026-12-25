import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamePage } from '@/app/_client/game-page';
import { makeInProcessApi } from './support/in-process-api';
import { makeUpdate } from './support/fixtures';
import { armLoad, armMove, flush, moveCalls, play } from './support/moves';
import { renderWithDeps, resetClientState } from './support/render';

beforeEach(() => {
  resetClientState();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function open(legalMoves: ReturnType<typeof play>[]) {
  const api = makeInProcessApi();
  armLoad(api, makeUpdate({ view: { version: 5, toAct: 0 }, legalMoves }));
  armMove(api, 200, makeUpdate({ view: { version: 6 }, legalMoves: [] }));
  renderWithDeps(<GamePage id="game-1" />, { api });
  await flush();
  return api;
}

describe('auto-play of the only legal card', () => {
  it('plays it after 0.5 s, once', async () => {
    const api = await open([play('2', 'S')]);
    await advance(499);
    expect(moveCalls(api)).toHaveLength(0);
    await advance(1);
    expect(moveCalls(api)).toHaveLength(1);
    await advance(2000);
    expect(moveCalls(api)).toHaveLength(1);
  });

  it('waits for the human when there are several legal cards', async () => {
    const api = await open([play('2', 'S'), play('K', 'D')]);
    await advance(2000);
    expect(moveCalls(api)).toHaveLength(0);
  });

  it('sends one move when the card is clicked before the delay ends', async () => {
    const api = await open([play('2', 'S')]);
    const card = screen.getAllByRole('button').find((b) => b.closest('ul') !== null);
    fireEvent.click(card!);
    await advance(2000);
    expect(moveCalls(api)).toHaveLength(1);
  });
});
