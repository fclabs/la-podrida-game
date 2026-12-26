import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GamePage } from '@/app/_client/game-page';
import { makeInProcessApi } from './support/in-process-api';
import { makeUpdate } from './support/fixtures';
import { armLoad, armMove, errorBody, flush, moveCalls, play } from './support/moves';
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
  it('plays it at once, only once', async () => {
    const api = await open([play('2', 'S')]);
    expect(moveCalls(api)).toHaveLength(1);
    await advance(2000);
    expect(moveCalls(api)).toHaveLength(1);
  });

  it('does not send it again after a rejected move', async () => {
    const api = makeInProcessApi();
    armLoad(api, makeUpdate({ view: { version: 5, toAct: 0 }, legalMoves: [play('2', 'S')] }));
    armMove(api, 403, errorBody('x'));
    api.failNext(
      {
        status: 200,
        body: makeUpdate({ view: { version: 5, toAct: 0 }, legalMoves: [play('2', 'S')] }),
      },
      { method: 'GET' },
    );
    renderWithDeps(<GamePage id="game-1" />, { api });
    await flush();
    await advance(2000);
    expect(moveCalls(api)).toHaveLength(1);
  });

  it('waits for the human when there are several legal cards', async () => {
    const api = await open([play('2', 'S'), play('K', 'D')]);
    await advance(2000);
    expect(moveCalls(api)).toHaveLength(0);
  });
});
