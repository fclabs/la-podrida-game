import type { PlayerView } from '@/src/domain/types';
import type { CSSProperties } from 'react';
import { CardView } from './card-view';
import { cardLabel } from './cards';
import { COPY } from './copy';
import { playRotationDeg, seatSlots } from './seat-layout';
import styles from './trick-pile.module.css';

type Play = PlayerView['currentTrick'][number];

interface TrickPileProps {
  plays: Play[];
  seats: { seat: number; name: string }[];
  /** The human's seat; the human is `bottom` (FR-1302). */
  you: number | null;
  deck: string | undefined;
}

/**
 * The current trick as a pile in the felt centre (FR-1304): each card is offset toward the seat
 * that played it and rotated by `playRotationDeg(seat)`; its accessible name carries the player's
 * name. An empty trick shows a placeholder named `Baza actual`.
 */
export function TrickPile({ plays, seats, you, deck }: TrickPileProps) {
  const slots = seatSlots(seats.length, you ?? 0);
  const nameOf = (seat: number): string =>
    seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);
  return (
    <div className={styles.pile} data-part="pile">
      <h3 className={styles.title}>{COPY.currentTrickLabel}</h3>
      {plays.length === 0 ? (
        <span
          className={styles.empty}
          data-part="pile-empty"
          role="img"
          aria-label={COPY.currentTrickLabel}
        />
      ) : (
        plays.map((p, i) => (
          <span
            key={`${p.seat}-${i}`}
            className={styles.play}
            data-part="pile-card"
            data-play-seat={p.seat}
            data-slot={slots[p.seat] ?? 'top'}
            style={{ '--rot': `${playRotationDeg(p.seat)}deg` } as CSSProperties}
            role="img"
            aria-label={COPY.playAria(nameOf(p.seat), cardLabel(p.card, deck).name)}
          >
            <span className={styles.face} aria-hidden="true">
              <CardView card={p.card} deck={deck} />
            </span>
          </span>
        ))
      )}
    </div>
  );
}
