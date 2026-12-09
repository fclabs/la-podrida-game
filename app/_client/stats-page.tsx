'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getStats } from './api';
import type { PlayerStatsBody, StatsBody } from './api-types';
import { COPY } from './copy';
import { useClientDeps, WithClientDeps } from './deps';
import { readName } from './player-name';
import styles from './stats-page.module.css';

const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

function num(value: number | null): string {
  return value === null ? '—' : nf.format(value);
}

function pct(value: number | null): string {
  return value === null ? '—' : `${nf.format(Math.round(value * 1000) / 10)}%`;
}

/** Same identity rule as the server (`normalizeName`): trimmed, single spaces, lower case. */
function sameName(a: string, b: string): boolean {
  const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
  return norm(a) !== '' && norm(a) === norm(b);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className={styles.stat}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function PlayerCard({ player, mine }: { player: PlayerStatsBody; mine: boolean }) {
  const p = player;
  const signed =
    p.avgTricksVsBid === null ? '—' : `${p.avgTricksVsBid > 0 ? '+' : ''}${num(p.avgTricksVsBid)}`;
  return (
    <article
      className={`${styles.card} ${mine ? styles.mine : ''}`}
      data-part="player-stats"
      data-player={p.key}
    >
      <h3 className={styles.name}>
        {p.name}
        {mine && <span className={styles.badge}>{COPY.statsYou}</span>}
      </h3>
      <dl className={styles.grid}>
        <Stat label={COPY.statsGames} value={num(p.games)} />
        <Stat label={COPY.statsWins} value={num(p.wins)} />
        <Stat label={COPY.statsWinRate} value={pct(p.winRate)} />
        <Stat label={COPY.statsAvgPlace} value={num(p.avgPlace)} />
        <Stat label={COPY.statsAvgScore} value={num(p.avgScore)} />
        <Stat label={COPY.statsBestScore} value={num(p.bestScore)} />
        <Stat label={COPY.statsWorstScore} value={num(p.worstScore)} />
        <Stat label={COPY.statsHandsMade} value={num(p.handsMade)} />
        <Stat label={COPY.statsHandsMissed} value={num(p.handsMissed)} />
        <Stat label={COPY.statsMadeRate} value={pct(p.madeRate)} />
        <Stat label={COPY.statsTricksWon} value={num(p.tricksWon)} />
        <Stat label={COPY.statsTricksBid} value={num(p.tricksBid)} />
        <Stat label={COPY.statsTricksMissed} value={num(p.tricksMissed)} />
        <Stat label={COPY.statsAvgMiss} value={num(p.avgMiss)} />
        <Stat label={COPY.statsOverMisses} value={num(p.overMisses)} />
        <Stat label={COPY.statsUnderMisses} value={num(p.underMisses)} />
        <Stat label={COPY.statsAvgBid} value={num(p.avgBid)} />
        <Stat label={COPY.statsTricksVsBid} value={signed} />
        <Stat label={COPY.statsZeroBids} value={num(p.zeroBids)} />
        <Stat label={COPY.statsZeroMade} value={num(p.zeroBidsMade)} />
        <Stat label={COPY.statsBestHand} value={num(p.bestHandPoints)} />
        <Stat label={COPY.statsMadeStreak} value={num(p.longestMadeStreak)} />
        <Stat label={COPY.statsMissStreak} value={num(p.longestMissStreak)} />
      </dl>
      <h4 className={styles.sub}>{COPY.statsByBid}</h4>
      <ul className={styles.bids}>
        {p.byBid.map((b) => (
          <li key={b.bid} className={styles.bidRow}>
            <span className={styles.bidLabel}>{b.bid}</span>
            <span
              className={styles.bar}
              role="img"
              aria-label={`${b.bid}: ${COPY.statsByBidHands(b.made, b.hands)}`}
            >
              <span className={styles.fill} style={{ width: `${(b.made / b.hands) * 100}%` }} />
            </span>
            <span className={styles.bidValue}>{COPY.statsByBidHands(b.made, b.hands)}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

function StatsView() {
  const deps = useClientDeps();
  const [stats, setStats] = useState<StatsBody | null>(null);
  const [failed, setFailed] = useState(false);
  const [myName, setMyName] = useState('');

  useEffect(() => {
    setMyName(readName(deps.storage()));
    let alive = true;
    void getStats(deps).then((result) => {
      if (!alive) return;
      if (result.kind === 'ok') setStats(result.body);
      else setFailed(true);
    });
    return () => {
      alive = false;
    };
  }, [deps]);

  // The visitor's own card goes first.
  const players =
    stats === null
      ? []
      : [...stats.players].sort(
          (a, b) => Number(sameName(b.name, myName)) - Number(sameName(a.name, myName)),
        );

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
            <Stat label={COPY.statsTotalGames} value={num(stats.totals.games)} />
            <Stat label={COPY.statsTotalHands} value={num(stats.totals.hands)} />
            <Stat label={COPY.statsTotalTricks} value={num(stats.totals.tricks)} />
            <Stat label={COPY.statsTotalMadeRate} value={pct(stats.totals.madeRate)} />
          </dl>
          {players.length > 0 && <h2 className={styles.section}>{COPY.statsPlayers}</h2>}
          {players.map((p) => (
            <PlayerCard key={p.key} player={p} mine={sameName(p.name, myName)} />
          ))}
          {stats.ais.length > 0 && <h2 className={styles.section}>{COPY.statsAis}</h2>}
          {stats.ais.map((p) => (
            <PlayerCard key={p.key} player={p} mine={false} />
          ))}
        </>
      )}
    </main>
  );
}

export function StatsPage() {
  return (
    <WithClientDeps>
      <StatsView />
    </WithClientDeps>
  );
}
