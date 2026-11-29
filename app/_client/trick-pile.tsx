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
  /**
   * The seat whose `card-played` event is playing now (the display model's `highlightSeat`), or
   * `null`. Its card, the last of the trick, gets the entry animation; no other state is kept.
   */
  enteringSeat?: number | null;
}

/**
 * The current trick (FR-1501): each play sits in a drop spot of the seat that played it, a span
 * with `data-part="seat-drop"` and `data-drop-seat`. CSS places the spot between that seat's box
 * and the felt centre by the seat's slot; the DOM is the same at every width. A play keeps its
 * tilt from `playRotationDeg(seat)` and its accessible name carries the player's name. An empty
 * trick renders only the visually hidden heading.
 */
export function TrickPile({ plays, seats, you, deck, enteringSeat = null }: TrickPileProps) {
  const slots = seatSlots(seats.length, you ?? 0);
  const nameOf = (seat: number): string =>
    seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);
  // FR-1360: only the newest card of a playing `card-played` event enters; once the queue is empty
  // (or after Saltar) the model has no highlight and nothing carries the animation class.
  const entering = (p: Play, i: number): boolean =>
    enteringSeat !== null && i === plays.length - 1 && p.seat === enteringSeat;
  return (
    <div className={styles.pile} data-part="pile">
      <h3 className={styles.title}>{COPY.currentTrickLabel}</h3>
      {plays.map((p, i) => (
        <span
          key={`${p.seat}-${i}`}
          className={styles.drop}
          data-part="seat-drop"
          data-drop-seat={p.seat}
          data-slot={slots[p.seat] ?? 'top'}
        >
          <span
            className={`${styles.play} ${entering(p, i) ? styles.entering : ''}`}
            data-part="pile-card"
            data-motion={entering(p, i) ? 'enter' : undefined}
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
        </span>
      ))}
    </div>
  );
}
