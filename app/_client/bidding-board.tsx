import { CardView } from './card-view';
import { COPY } from './copy';
import type { DisplayModel } from './display';
import styles from './bidding-board.module.css';

interface BiddingBoardProps {
  model: DisplayModel;
  toAct: number | null;
  deck: string | undefined;
  /** A `bid-made` event is playing: the highlighted seat's bid pops. */
  bidEventPlaying: boolean;
}

/**
 * The table during bidding: trump and the tricks total (bids so far / cards) are large, the
 * players and their bids are small chips. Short enough that the board, the hand and the bid bar
 * fit a phone screen with no scrolling.
 */
export function BiddingBoard({ model, toAct, deck, bidEventPlaying }: BiddingBoardProps) {
  const cards = model.handPlan[model.handIndex] ?? 0;
  const asked = model.seats.reduce((sum, s) => sum + (s.bid ?? 0), 0);
  return (
    <section className={styles.board} data-part="bidding-summary">
      <h2 className={styles.handLine} data-part="hand-line">
        {COPY.handShort(model.handIndex, model.handPlan.length)}
      </h2>
      <div className={styles.summary}>
        <div className={styles.trump} data-part="trump">
          {model.trumpCard !== null ? (
            <>
              <span className={styles.label}>{COPY.trumpLabel}</span>
              <CardView card={model.trumpCard} deck={deck} />
              {model.trumpCardInDealerHand && (
                <span className={styles.flag}>{COPY.trumpInDealerHand}</span>
              )}
            </>
          ) : (
            <span className={styles.noTrump}>{COPY.noTrump}</span>
          )}
        </div>
        <div className={styles.tricks} data-part="tricks-total">
          <span className={styles.label}>{COPY.tricksLabel}</span>
          <span className={styles.total}>
            {asked}
            <span className={styles.of}>/{cards}</span>
          </span>
        </div>
      </div>
      <ul className={styles.players} role="list">
        {model.seats.map((s) => {
          const flags = [
            ...(model.dealer === s.seat ? [COPY.dealerMarker] : []),
            ...(toAct === s.seat ? [COPY.turnMarker] : []),
          ];
          const highlighted = model.highlightSeat === s.seat;
          return (
            <li
              key={s.seat}
              data-seat={s.seat}
              data-turn={toAct === s.seat ? 'true' : 'false'}
              data-highlight={highlighted ? 'true' : undefined}
              aria-label={COPY.seatAria(s.name, s.bid, s.tricksWon, s.cardCount, flags)}
              className={`${styles.player} ${toAct === s.seat ? styles.turn : ''} ${
                highlighted ? styles.highlight : ''
              }`}
            >
              <span className={styles.name}>
                {s.name}
                {model.dealer === s.seat && (
                  <span className={styles.dealer} role="img" aria-label={COPY.dealerMarker}>
                    {COPY.dealerInitial}
                  </span>
                )}
              </span>
              <span
                className={`${styles.bid} ${bidEventPlaying && highlighted ? styles.pop : ''}`}
                data-part="indicator"
                data-motion={bidEventPlaying && highlighted ? 'pop' : undefined}
              >
                {s.bid === null ? COPY.noBid : s.bid}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
