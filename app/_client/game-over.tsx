import type { PlayerView } from '@/src/domain/types';
import Link from 'next/link';
import { COPY } from './copy';
import styles from './game-over.module.css';
import { Avatar } from './seat';

interface GameOverProps {
  /** `finalRanking` of the shown view (FR-926). */
  ranking: NonNullable<PlayerView['finalRanking']>;
  seats: { seat: number; name: string }[];
  /** Opens the score sheet (`Planilla`), offered only here below the final scores. */
  onOpenSheet: () => void;
}

/**
 * The game-over screen (FR-926, FR-1331): the ranking on the felt in ascending place order, tied
 * seats share a place and every seat of place 1 is highlighted.
 */
export function GameOver({ ranking, seats, onOpenSheet }: GameOverProps) {
  const nameOf = (seat: number): string =>
    seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);
  // Array.prototype.sort is stable: tied seats keep the order the server gave them.
  const rows = [...ranking].sort((a, b) => a.place - b.place);
  return (
    <section className={styles.over} aria-label={COPY.gameOverTitle} data-part="game-over">
      <h2 className={styles.title}>{COPY.gameOverTitle}</h2>
      <ol className={styles.rows}>
        {rows.map((r) => (
          <li
            key={r.seat}
            className={`${styles.row} ${r.place === 1 ? styles.winner : ''}`}
            data-seat={r.seat}
            data-place={r.place}
            data-highlight={r.place === 1 ? 'true' : undefined}
          >
            <span className={styles.place}>{r.place}</span>
            <Avatar seat={r.seat} name={nameOf(r.seat)} />
            <span className={styles.name}>{nameOf(r.seat)}</span>
            <span className={styles.total}>{r.total}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn-secondary" onClick={onOpenSheet}>
        {COPY.scoreSheet}
      </button>
      <Link className="btn-secondary" href={`/stats?players=${seats.length}`}>
        {COPY.stats}
      </Link>
      <Link className={`btn-primary ${styles.link}`} href="/">
        {COPY.newGame}
      </Link>
    </section>
  );
}
