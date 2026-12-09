// The /stats page: loads GET /api/stats, shows the visitor's own card first, handles empty and error.
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { ClientDepsProvider } from '@/app/_client/deps';
import { writeName } from '@/app/_client/player-name';
import { StatsPage } from '@/app/_client/stats-page';
import type { PlayerStatsBody, StatsBody } from '@/app/_client/api-types';
import { makeDeps } from './support/render';
import { makeInProcessApi } from './support/in-process-api';

function player(name: string, over: Partial<PlayerStatsBody> = {}): PlayerStatsBody {
  return {
    key: `human:${name.toLowerCase()}`,
    name,
    kind: 'human',
    games: 4,
    wins: 1,
    winRate: 0.25,
    avgPlace: 2.5,
    avgScore: 120,
    bestScore: 200,
    worstScore: 50,
    hands: 40,
    handsMade: 20,
    handsMissed: 20,
    madeRate: 0.5,
    tricksWon: 60,
    tricksBid: 55,
    tricksMissed: 30,
    avgMiss: 1.5,
    overMisses: 12,
    underMisses: 8,
    avgBid: 1.4,
    avgTricksVsBid: 0.125,
    zeroBids: 5,
    zeroBidsMade: 3,
    maxBid: 6,
    bestHandPoints: 16,
    longestMadeStreak: 4,
    longestMissStreak: 3,
    byBid: [{ bid: 0, hands: 5, made: 3 }],
    lastPlayedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

function renderStats(response: () => Response) {
  const api = makeInProcessApi();
  const deps = makeDeps(api, { fetch: () => Promise.resolve(response()) });
  return render(
    <ClientDepsProvider value={deps}>
      <StatsPage />
    </ClientDepsProvider>,
  );
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => window.localStorage.clear());

describe('stats page', () => {
  it('shows the visitor first, marked as theirs, with the key numbers', async () => {
    writeName(window.localStorage, 'Fede');
    const body: StatsBody = {
      totals: { games: 6, hands: 120, tricks: 300, madeRate: 0.4, humans: 6 },
      players: [player('Ana', { games: 9 }), player('fede')],
      ais: [player('tree-bid-v3', { key: 'ai:tree-bid-v3', kind: 'ai' })],
    };
    renderStats(() => json(body));
    await waitFor(() => expect(screen.getByText('fede')).toBeTruthy());
    const cards = [...document.querySelectorAll('[data-part="player-stats"]')];
    expect(cards.map((c) => c.getAttribute('data-player'))).toEqual([
      'human:fede',
      'human:ana',
      'ai:tree-bid-v3',
    ]);
    expect(screen.getByText(COPY.statsYou)).toBeTruthy();
    expect(screen.getAllByText(COPY.statsAvgMiss).length).toBe(3);
    expect(screen.getAllByText('50%').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: COPY.statsBack }).getAttribute('href')).toBe('/');
  });

  it('says so when no game has finished', async () => {
    renderStats(() =>
      json({
        totals: { games: 0, hands: 0, tricks: 0, madeRate: null, humans: 0 },
        players: [],
        ais: [],
      }),
    );
    await waitFor(() => expect(screen.getByText(COPY.statsEmpty)).toBeTruthy());
  });

  it('shows an alert when the request fails', async () => {
    renderStats(() => json({ error: { code: 'internal' } }, 500));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(COPY.statsLoadFailed));
  });
});
