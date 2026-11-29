'use client';

import type { PlayerView } from '@/src/domain/types';
import { useId, useRef, useState } from 'react';
import { CardView } from './card-view';
import { COPY } from './copy';
import { Dialog } from './dialog';
import styles from './last-trick-dialog.module.css';

type LastTrick = NonNullable<PlayerView['lastTrick']>;

interface LastTrickDialogProps {
  lastTrick: LastTrick;
  /** Seat names, for the winner line and the plays. */
  seats: { seat: number; name: string }[];
  deck: string | undefined;
}

/**
 * The secondary last-trick button and the native dialog it opens (FR-1306): the winner and the
 * plays in order. The page renders it only when `lastTrick` is not null.
 */
export function LastTrickDialog({ lastTrick, seats, deck }: LastTrickDialogProps) {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const nameOf = (seat: number): string =>
    seats.find((s) => s.seat === seat)?.name ?? COPY.seatFallback(seat);
  return (
    <>
      <button
        ref={opener}
        type="button"
        className="btn-secondary"
        data-part="last-trick-button"
        onClick={() => setOpen(true)}
      >
        {COPY.lastTrickLabel}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} opener={opener} labelledBy={titleId}>
        <h2 id={titleId}>{COPY.lastTrickLabel}</h2>
        <p className={styles.winner}>{COPY.lastTrickWinner(nameOf(lastTrick.winner))}</p>
        <ul className={styles.plays}>
          {lastTrick.plays.map((p, i) => (
            <li key={`${p.seat}-${i}`} className={styles.play}>
              <span>{nameOf(p.seat)}</span>
              <CardView card={p.card} deck={deck} />
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  );
}
