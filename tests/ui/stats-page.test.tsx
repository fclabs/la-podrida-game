// The /stats page: loads GET /api/stats, shows the pooled human and AI groups, handles empty and error.
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';
import { ClientDepsProvider } from '@/app/_client/deps';
import { StatsPage } from '@/app/_client/stats-page';
import type { GroupStatsBody, StatsBody } from '@/app/_client/api-types';
import { makeDeps } from './support/render';
import { makeInProcessApi } from './support/in-process-api';

function group(over: Partial<GroupStatsBody> = {}): GroupStatsBody {
  return {
    seats: 4,
    wins: 1,
    winRate: 0.25,
    avgScore: 100,
    bestScore: 200,
    madeRate: 0.5,
    avgMiss: 1.5,
    scoreMean: 100,
    scoreSd: 20,
    latestScores: [120],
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

describe('stats page', () => {
  it('draws one curve with the latest scores and the AI average, and lists each model', async () => {
    const body: StatsBody = {
      players: 3,
      totals: { games: 6, hands: 120 },
      scores: { scoreMean: 100, scoreSd: 20 },
      human: group({ latestScores: [120] }),
      ai: group({ scoreMean: 130, latestScores: [90, 150] }),
      models: [
        { strategy: 'model-a', seats: 6, scoreMean: 125, scoreSd: 12.5 },
        { strategy: 'model-b', seats: 6, scoreMean: 135, scoreSd: 8 },
      ],
    };
    renderStats(() => json(body));
    await waitFor(() => expect(document.querySelector('[data-part="stats-curve"]')).toBeTruthy());
    expect(document.querySelectorAll('svg').length).toBe(1);
    const curve = document.querySelector('[data-part="stats-curve"]')!;
    const kinds = [...curve.querySelectorAll('[data-part="curve-mark"]')].map((m) =>
      m.getAttribute('data-kind'),
    );
    expect(kinds).toEqual(['ai-mean', 'ai', 'ai', 'human']);
    expect(curve.textContent).toContain(COPY.statsCurveAiMeanLegend('130'));
    // 120 is one sd above the mean of 100 (sd 20): better than 84% of games.
    expect(curve.textContent).toContain(COPY.statsCurveLatest('120', 84));
    // Sigma marks: μ and ±1σ to ±3σ, each with the score it falls on.
    const sigmas = [...curve.querySelectorAll('[data-part="curve-sigma"]')];
    expect(sigmas.map((g) => g.textContent)).toEqual([
      '−3σ40',
      '−2σ60',
      '−1σ80',
      'μ100',
      '+1σ120',
      '+2σ140',
      '+3σ160',
    ]);
    expect(curve.textContent).toContain(COPY.statsCurveSd('20'));
    const rows = [...document.querySelectorAll('[data-part="stats-models"] tbody tr')];
    expect(rows.map((r) => [...r.children].map((c) => c.textContent))).toEqual([
      ['model-a', '125', '12,5'],
      ['model-b', '135', '8'],
    ]);
    expect(document.querySelector('[data-part="human-stats"]')!.textContent).toContain('25%');
    expect(screen.getByRole('link', { name: COPY.statsBack }).getAttribute('href')).toBe('/');
  });

  it('asks for more games when the scores have no spread', async () => {
    const body: StatsBody = {
      players: 3,
      totals: { games: 1, hands: 20 },
      scores: { scoreMean: 100, scoreSd: 0 },
      human: group({ seats: 1 }),
      ai: group(),
      models: [],
    };
    renderStats(() => json(body));
    await waitFor(() => expect(screen.getByText(COPY.statsCurveNeedMore)).toBeTruthy());
  });

  it('says so when no game has finished', async () => {
    renderStats(() =>
      json({
        players: 3,
        totals: { games: 0, hands: 0 },
        scores: { scoreMean: null, scoreSd: null },
        models: [],
        human: group({ seats: 0 }),
        ai: group({ seats: 0 }),
      }),
    );
    await waitFor(() => expect(screen.getByText(COPY.statsEmpty)).toBeTruthy());
  });

  it('shows an alert when the request fails', async () => {
    renderStats(() => json({ error: { code: 'internal' } }, 500));
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(COPY.statsLoadFailed));
  });
});
