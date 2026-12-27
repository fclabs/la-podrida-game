'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getStats } from './api';
import type { GroupStatsBody, ModelStatsBody, StatsBody } from './api-types';
import { COPY } from './copy';
import { useClientDeps, WithClientDeps } from './deps';
import styles from './stats-page.module.css';

const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1 });

function num(value: number | null): string {
  return value === null ? '—' : nf.format(value);
}

function pct(value: number | null): string {
  return value === null ? '—' : `${nf.format(Math.round(value * 1000) / 10)}%`;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.stat}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

const MARK_CLASS: Record<string, string | undefined> = {
  human: styles.markHuman,
  ai: styles.markAi,
  'ai-mean': styles.markAiMean,
};

/** Standard normal CDF (Abramowitz–Stegun 7.1.26 erf approximation). */
function normalCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    t *
    (0.254829592 + t * (-0.284496736 + t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const erf = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + (z < 0 ? -erf : erf));
}

const W = 320;
const H = 152;
const PAD = { top: 12, bottom: 36, side: 16 };
const SIGMAS = [-3, -2, -1, 0, 1, 2, 3];

/**
 * One normal curve, fitted to every final score, with the latest game's scores (humans red, AIs
 * blue) and the AI average (white) marked on it. Needs a spread to draw anything.
 */
function BellCurve({ stats }: { stats: StatsBody }) {
  const { scoreMean: mean, scoreSd: sd } = stats.scores;
  if (mean === null || sd === null || sd === 0) {
    return <p className={styles.message}>{COPY.statsCurveNeedMore}</p>;
  }
  const aiMean = stats.ai.scoreMean;
  // Drawn in this order, so a human dot is never hidden under another one.
  const marks = [
    ...(aiMean === null ? [] : [{ score: aiMean, kind: 'ai-mean' }]),
    ...stats.ai.latestScores.map((score) => ({ score, kind: 'ai' })),
    ...stats.human.latestScores.map((score) => ({ score, kind: 'human' })),
  ];
  // Show ±3 sd, widened so that every mark is inside the chart.
  const lo = Math.min(mean - 3 * sd, ...marks.map((m) => m.score - sd * 0.25));
  const hi = Math.max(mean + 3 * sd, ...marks.map((m) => m.score + sd * 0.25));
  const pdf = (x: number): number => Math.exp(-0.5 * ((x - mean) / sd) ** 2);
  const sx = (x: number): number => PAD.side + ((x - lo) / (hi - lo)) * (W - 2 * PAD.side);
  const sy = (y: number): number => H - PAD.bottom - y * (H - PAD.bottom - PAD.top);
  const steps = 60;
  const pts = Array.from({ length: steps + 1 }, (_, i) => {
    const x = lo + ((hi - lo) * i) / steps;
    return [sx(x), sy(pdf(x))] as const;
  });
  const line = pts
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  const area = `${line} L${sx(hi).toFixed(1)},${sy(0)} L${sx(lo).toFixed(1)},${sy(0)} Z`;
  return (
    <div data-part="stats-curve">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={styles.curve}
        role="img"
        aria-label={COPY.statsCurveTitle}
      >
        <path d={area} className={styles.curveArea} />
        <path d={line} className={styles.curveLine} fill="none" />
        <line x1={PAD.side} x2={W - PAD.side} y1={sy(0)} y2={sy(0)} className={styles.curveAxis} />
        {SIGMAS.map((k) => {
          const x = sx(mean + k * sd);
          return (
            <g key={k} data-part="curve-sigma">
              <line
                x1={x}
                x2={x}
                y1={sy(pdf(mean + k * sd))}
                y2={sy(0)}
                className={styles.curveSigma}
              />
              <text x={x} y={H - 20} textAnchor="middle" className={styles.curveTick}>
                {k === 0 ? 'μ' : `${k > 0 ? '+' : '−'}${Math.abs(k)}σ`}
              </text>
              <text x={x} y={H - 7} textAnchor="middle" className={styles.curveTick}>
                {num(mean + k * sd)}
              </text>
            </g>
          );
        })}
        {marks.map((m, i) => (
          <g key={i} data-part="curve-mark" data-kind={m.kind} className={MARK_CLASS[m.kind]}>
            <line x1={sx(m.score)} x2={sx(m.score)} y1={sy(pdf(m.score))} y2={sy(0)} />
            <circle cx={sx(m.score)} cy={sy(pdf(m.score))} r={4.5} />
          </g>
        ))}
      </svg>
      <ul className={styles.legend}>
        <li className={styles.markHuman}>{COPY.statsCurveHumanLegend}</li>
        <li className={styles.markAi}>{COPY.statsCurveAiLegend}</li>
        {aiMean !== null && (
          <li className={styles.markAiMean}>{COPY.statsCurveAiMeanLegend(num(aiMean))}</li>
        )}
      </ul>
      <p className={styles.markNote}>{COPY.statsCurveSd(num(sd))}</p>
      {stats.human.latestScores.map((m, i) => (
        <p key={i} className={styles.markNote}>
          {COPY.statsCurveLatest(num(m), Math.round(normalCdf((m - mean) / sd) * 100))}
        </p>
      ))}
    </div>
  );
}

function ModelTable({ models }: { models: ModelStatsBody[] }) {
  if (models.length === 0) return null;
  return (
    <table className={styles.models} data-part="stats-models">
      <caption>{COPY.statsModels}</caption>
      <thead>
        <tr>
          <th scope="col">{COPY.statsModel}</th>
          <th scope="col">{COPY.statsModelMean}</th>
          <th scope="col">{COPY.statsModelSd}</th>
        </tr>
      </thead>
      <tbody>
        {models.map((m) => (
          <tr key={m.strategy}>
            <th scope="row">{m.strategy}</th>
            <td>{num(m.scoreMean)}</td>
            <td>{num(m.scoreSd)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function GroupCard({ title, group, part }: { title: string; group: GroupStatsBody; part: string }) {
  return (
    <article className={styles.card} data-part={part}>
      <h2 className={styles.name}>{title}</h2>
      <dl className={styles.grid}>
        <Stat label={COPY.statsWinRate} value={pct(group.winRate)} />
        <Stat label={COPY.statsAvgScore} value={num(group.avgScore)} />
        <Stat label={COPY.statsBestScore} value={num(group.bestScore)} />
        <Stat label={COPY.statsMadeRate} value={pct(group.madeRate)} />
        <Stat label={COPY.statsAvgMiss} value={num(group.avgMiss)} />
      </dl>
    </article>
  );
}

function StatsView({ players }: { players?: number }) {
  const deps = useClientDeps();
  const [stats, setStats] = useState<StatsBody | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    void getStats(deps, players).then((result) => {
      if (!alive) return;
      if (result.kind === 'ok') setStats(result.body);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [deps, players]);

  return (
    <main className={`container-narrow ${styles.page}`}>
      <header className={styles.header}>
        <h1 className={styles.title}>{COPY.statsTitle}</h1>
        <Link className="btn-secondary" href="/">
          {COPY.statsBack}
        </Link>
      </header>
      {failed && (
        <p role="alert" className={styles.message}>
          {COPY.statsLoadFailed}
        </p>
      )}
      {stats === null && !failed && <p className={styles.message}>{COPY.loading}</p>}
      {stats !== null && stats.totals.games === 0 && (
        <p className={styles.message}>{COPY.statsEmpty}</p>
      )}
      {stats !== null && stats.totals.games > 0 && (
        <>
          <dl className={`${styles.card} ${styles.grid}`} data-part="stats-totals">
            <Stat label={COPY.statsPlayers} value={num(stats.players)} />
            <Stat label={COPY.statsTotalGames} value={num(stats.totals.games)} />
            <Stat label={COPY.statsTotalHands} value={num(stats.totals.hands)} />
          </dl>
          <section className={styles.card}>
            <h2 className={styles.name}>{COPY.statsCurveTitle}</h2>
            <BellCurve stats={stats} />
            <ModelTable models={stats.models} />
          </section>
          <GroupCard title={COPY.statsHumans} group={stats.human} part="human-stats" />
          <GroupCard title={COPY.statsAis} group={stats.ai} part="ai-stats" />
        </>
      )}
    </main>
  );
}

/** `players`: only games of that size; without it, the size of the latest game. */
export function StatsPage({ players }: { players?: number }) {
  return (
    <WithClientDeps>
      <StatsView players={players} />
    </WithClientDeps>
  );
}
