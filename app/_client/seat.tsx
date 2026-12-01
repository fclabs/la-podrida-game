import { CardBack } from './card-back';
import { COPY } from './copy';
import styles from './seat.module.css';
import type { SeatSlot } from './seat-layout';

/** The avatar palette size (FR-1303): colours live in `seat.module.css` as `[data-avatar]`. */
const AVATAR_COLOURS = 6;

/** The round avatar (FR-1303): the name's first letter on a colour picked by seat index. */
export function Avatar({ seat, name }: { seat: number; name: string }) {
  return (
    <span className={styles.avatar} data-avatar={seat % AVATAR_COLOURS} aria-hidden="true">
      {Array.from(name)[0]?.toUpperCase() ?? ''}
    </span>
  );
}

interface SeatProps {
  seat: number;
  name: string;
  isYou: boolean;
  slot: SeatSlot;
  cardCount: number;
  bid: number | null;
  tricksWon: number;
  isDealer: boolean;
  /** Every bid is in: the indicator shows whether the seat is on target. */
  playing?: boolean;
  isTurn: boolean;
  highlighted: boolean;
  /** A `bid-made` event for this seat is playing: its indicator pops (FR-1362). */
  popping?: boolean;
}

/** One seat of the table (FR-1303): avatar, name, face-down stack, `won / bid` and badges. */
export function Seat(props: SeatProps) {
  const {
    seat,
    name,
    isYou,
    slot,
    cardCount,
    bid,
    tricksWon,
    isDealer,
    playing = false,
    isTurn,
    highlighted,
    popping,
  } = props;
  const flags = [...(isDealer ? [COPY.dealerMarker] : []), ...(isTurn ? [COPY.turnMarker] : [])];
  const result = !playing ? 'none' : tricksWon === bid ? 'met' : 'unmet';
  return (
    <li
      data-seat={seat}
      data-slot={slot}
      data-highlight={highlighted ? 'true' : undefined}
      data-turn={isTurn ? 'true' : 'false'}
      aria-label={COPY.seatAria(
        isYou ? `${name} ${COPY.you}` : name,
        bid,
        tricksWon,
        cardCount,
        flags,
      )}
      className={`${styles.seat} ${highlighted ? styles.highlight : ''} ${isTurn ? styles.turn : ''}`}
    >
      <span className={styles.who}>
        <Avatar seat={seat} name={name} />
        <span className={styles.name}>
          {name}
          {isYou ? ` ${COPY.you}` : ''}
        </span>
      </span>
      <span className={styles.stats}>
        <span className={styles.stack} data-part="stack" aria-hidden="true">
          {cardCount > 0 && <CardBack />}
          <span className={styles.count}>{cardCount}</span>
        </span>
        <span
          className={`${styles.indicator} ${popping ? styles.pop : ''}`}
          data-part="indicator"
          data-result={result}
          data-motion={popping ? 'pop' : undefined}
        >
          {COPY.seatIndicator(tricksWon, bid)}
        </span>
      </span>
      {isDealer && (
        <span className={styles.dealer} role="img" aria-label={COPY.dealerMarker}>
          {COPY.dealerInitial}
        </span>
      )}
    </li>
  );
}
