import type { PlayerView } from '@/src/domain/types';
import type { CSSProperties } from 'react';
import { CardView } from './card-view';
import { cardLabel } from './cards';
import { COPY } from './copy';
import { seatSlots } from './seat-layout';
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
  /**
   * The seat the server says is winning the trick (display model `leader`), or `null` when
   * unknown. Never computed here (BR-1501): the play of that seat gets the mark.
   */
  leader?: number | null;
}

/**
 * The current trick (FR-1501): one line in the middle of the table, plays in order of play from
 * the left whoever played them. Each play sits in a span with `data-part="seat-drop"` and
 * `data-drop-seat`; the winning card shows its player's name below. Same at every width. Plays are not tilted. A play's accessible name carries the player's name. An empty
 * trick renders only the visually hidden heading.
 */
export function TrickPile({
  plays,
  seats,
  you,
  deck,
  enteringSeat = null,
  leader = null,
}: TrickPileProps) {
  const slots = seatSlots(seats.length, you ?? 0);
  const nameOf = (seat: number): string =>
    seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);
  // FR-1360: only the newest card of a playing `card-played` event enters; once the queue is empty
  // (or after Saltar) the model has no highlight and nothing carries the animation class.
  const entering = (p: Play, i: number): boolean =>
    enteringSeat !== null && i === plays.length - 1 && p.seat === enteringSeat;
  // FR-1505/FR-1506: with a known leader among the plays, that play is marked and, when the trick
  // has more than one play, the others are dimmed. An unknown leader marks and dims nothing.
  const known = leader !== null && plays.some((p) => p.seat === leader);
  return (
    <div
      className={styles.pile}
      data-part="pile"
      style={{ '--slots': Math.max(seats.length, 1) } as CSSProperties}
    >
      <h3 className={styles.title}>{COPY.currentTrickLabel}</h3>
      {plays.map((p, i) => {
        const isLeader = known && p.seat === leader;
        const dimmed = known && !isLeader;
        const name = COPY.playAria(nameOf(p.seat), cardLabel(p.card, deck).name);
        return (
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
              data-leader={isLeader ? 'true' : undefined}
              data-dimmed={dimmed ? 'true' : undefined}
              data-slot={slots[p.seat] ?? 'top'}
              role="img"
              aria-label={isLeader ? `${name}${COPY.leaderAriaSuffix}` : name}
            >
              <span className={styles.face} aria-hidden="true">
                <CardView card={p.card} deck={deck} />
              </span>
            </span>
            {isLeader && (
              <span className={styles.winner} data-part="winner-name" aria-hidden="true">
                {nameOf(p.seat)}
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}
