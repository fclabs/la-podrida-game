import { CardBack } from './card-back';
import { CardView } from './card-view';
import { COPY } from './copy';
import type { DisplayModel } from './display';
import styles from './bidding-board.module.css';

interface BiddingBoardProps {
  model: DisplayModel;
  toAct: number | null;
  deck: string | undefined;
  /** Cards left in the draw pile. */
  deckLeft: number;
  /** A `bid-made` event is playing: the highlighted seat's bid pops. */
  bidEventPlaying: boolean;
}

/**
 * The table during bidding, in the same proportions as the playing felt: the players top down in
 * bidding order (dealer last) with what each one asked, the trump and the tricks total (bids so far
 * / cards) large beside them.
 */
export function BiddingBoard({ model, toAct, deck, deckLeft, bidEventPlaying }: BiddingBoardProps) {
  const cards = model.handPlan[model.handIndex] ?? 0;
  const asked = model.seats.reduce((sum, s) => sum + (s.bid ?? 0), 0);
  const n = model.seats.length;
  const turnOf = (seat: number) => (seat - model.dealer - 1 + n) % n;
  const inOrder = [...model.seats].sort((a, b) => turnOf(a.seat) - turnOf(b.seat));
  return (
    <section className={styles.board} data-part="bidding-summary" data-crowded={n > 4}>
      <h2 className={styles.handLine} data-part="hand-line">
        {COPY.handShort(model.handIndex, model.handPlan.length, cards)}
      </h2>
      <div className={styles.trump} data-part="trump">
        <div className={styles.pile}>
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
        <div className={styles.pile} data-part="deck-pile">
          <span className={styles.label}>{COPY.deckCount(deckLeft)}</span>
          <CardBack empty={deckLeft === 0} />
        </div>
      </div>
      <ol className={styles.players} role="list">
        {inOrder.map((s, i) => {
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
              <span className={styles.turnNumber} aria-hidden="true">
                {i + 1}
              </span>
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
                {s.bid === null ? COPY.noBid : COPY.bidAsked(s.bid)}
              </span>
            </li>
          );
        })}
      </ol>
      <div className={styles.tricks} data-part="tricks-total">
        <span className={styles.label}>{COPY.tricksLabel}</span>
        <span className={styles.total}>
          {asked}
          <span className={styles.of}>/{cards}</span>
        </span>
      </div>
    </section>
  );
}
