import type { LegalMove } from '@/src/domain/types';
import { bidOptions } from './bid-options';
import { COPY } from './copy';
import styles from './bid-bar.module.css';

interface BidBarProps {
  legalMoves: LegalMove[];
  /** The length of the human's hand: K, so the bar shows `0..K` (FR-1320). */
  handSize: number;
  /** True while a move request is in flight or awaiting retry (FR-913, FR-1323). */
  disabled: boolean;
  onBid: (moveId: string) => void;
}

/**
 * FR-1320, FR-1321: every number `0..K`; a number without a legal bid is a struck-through,
 * disabled `<n>, prohibido`. Nothing is rendered when `legalMoves` has no bid.
 */
export function BidBar({ legalMoves, handSize, disabled, onBid }: BidBarProps) {
  if (!legalMoves.some((m) => m.move.type === 'bid')) return null;
  const options = bidOptions(legalMoves, handSize);
  return (
    <div className={styles.wrap}>
      <p id="bid-prompt" className={styles.prompt}>
        {COPY.bidPrompt}
      </p>
      <div className={styles.bar} role="group" aria-labelledby="bid-prompt">
        {options.map((o) =>
          o.moveId === null ? (
            <button
              key={o.tricks}
              type="button"
              className={`btn-primary btn-disabled ${styles.forbidden}`}
              disabled
              aria-label={COPY.bidForbiddenAria(String(o.tricks))}
            >
              {o.tricks}
            </button>
          ) : (
            <button
              key={o.tricks}
              type="button"
              className={disabled ? 'btn-primary btn-disabled' : 'btn-primary'}
              disabled={disabled}
              onClick={() => onBid(o.moveId as string)}
            >
              {o.tricks}
            </button>
          ),
        )}
      </div>
    </div>
  );
}
