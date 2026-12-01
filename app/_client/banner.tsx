import type { ScoreBoard } from '@/src/domain/types';
import { COPY } from './copy';
import type { Banner as BannerData, DisplayModel } from './display';
import styles from './banner.module.css';

interface BannerProps {
  banner: BannerData;
  seats: DisplayModel['seats'];
  /** The adopted view's scoreboard, source of each seat's hand points and running total. */
  scoreboard?: ScoreBoard | null;
  /** The human's seat, highlighted like the reduced score sheet; `null` when unknown. */
  you?: number | null;
}

/**
 * The hand-completed banner (FR-921): `Fin de la mano N` and one row per seat, best total first,
 * in the reduced score sheet's style: bid/tricks (green when made, yellow when missed), the
 * hand's points and the running total.
 */
export function Banner({ banner, seats, scoreboard = null, you = null }: BannerProps) {
  const nameOf = (seat: number): string =>
    seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);
  const done = (scoreboard?.hands ?? []).filter((h) => banner.handIndex >= h.handIndex);
  const pointsOf = (seat: number, handIndex: number): number | null =>
    done.find((h) => h.handIndex === handIndex)?.perSeat.find((p) => p.seat === seat)?.points ??
    null;
  const rows = banner.perSeat
    .map((p) => ({
      ...p,
      points: pointsOf(p.seat, banner.handIndex),
      total: done.reduce(
        (sum, h) => sum + (h.perSeat.find((x) => x.seat === p.seat)?.points ?? 0),
        0,
      ),
    }))
    .sort((a, b) => b.total - a.total || a.seat - b.seat);
  const known = scoreboard !== null;
  return (
    <div className={styles.banner} role="status" data-testid="hand-banner">
      <strong>{COPY.handCompleted(banner.handIndex)}</strong>
      <ul className={styles.list}>
        {rows.map((p) => (
          <li key={p.seat} data-you={you === p.seat ? 'true' : undefined}>
            <span className={styles.name}>{nameOf(p.seat)}</span>
            <span
              className={styles.chip}
              data-result={p.tricks === p.bid ? 'met' : 'unmet'}
              title={`${COPY.seatTricks} / ${COPY.seatBid}`}
            >
              {p.tricks}/{p.bid}
            </span>
            {known && (
              <>
                <span className={styles.points} title={COPY.points}>
                  {p.points === null ? '' : p.points > 0 ? `+${p.points}` : p.points}
                </span>
                <strong className={styles.total} title={COPY.total}>
                  {p.total}
                </strong>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
