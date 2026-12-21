import { cardLabel } from './cards';
import styles from './card-view.module.css';
import type { PlayerView } from '@/src/domain/types';

type Card = PlayerView['yourHand'][number];

interface CardViewProps {
  card: Card;
  deck: string | undefined;
  /** When given the card is a `<button>` (FR-934); otherwise a non-interactive element. */
  onClick?: () => void;
  disabled?: boolean;
  dimmed?: boolean;
  /** Pre-selected to play automatically on the player's turn. */
  selected?: boolean;
  /** The card is of the trump suit: drawn on a yellow face. */
  trump?: boolean;
}

// french-52 suits are drawn as inline SVG paths (D-003), never as text glyphs (FR-1311).
const SUIT_PATHS: Record<string, string> = {
  S: 'M12 2C9 7 4 10 4 14a4 4 0 0 0 7 2.6c-.1 2-.7 3.6-2 5.4h6c-1.3-1.8-1.9-3.4-2-5.4A4 4 0 0 0 20 14c0-4-5-7-8-12z',
  H: 'M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z',
  D: 'M12 2l7 10-7 10-7-10z',
  C: 'M12 2a4.2 4.2 0 0 0-3.4 6.7A4.2 4.2 0 1 0 11 15.4c-.1 2.4-.7 4.2-2 6.6h6c-1.3-2.4-1.9-4.2-2-6.6a4.2 4.2 0 1 0 2.4-6.7A4.2 4.2 0 0 0 12 2z',
};

const COURT_RANKS: Record<'french' | 'spanish', string[]> = {
  french: ['J', 'Q', 'K'],
  spanish: ['S', 'C', 'R'],
};

function Suit({ card, shown, spanish }: { card: Card; shown: string; spanish: boolean }) {
  const path = spanish ? undefined : SUIT_PATHS[card.suit];
  if (path === undefined) return <span className={styles.word}>{shown}</span>;
  return (
    <svg className={styles.svg} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path d={path} fill="currentColor" />
    </svg>
  );
}

/**
 * A card face drawn with CSS and inline SVG (FR-1310, FR-1311) and an accessible name (FR-934).
 * Rank and suit at the top-left and, rotated, at the bottom-right; one suit mark truly centred
 * (oversized on an ace), with no rank text in the centre on any card.
 */
export function CardView({
  card,
  deck,
  onClick,
  disabled,
  dimmed,
  selected,
  trump,
}: CardViewProps) {
  const label = cardLabel(card, deck);
  const spanish = deck === 'spanish-40';
  const kind = COURT_RANKS[spanish ? 'spanish' : 'french'].includes(card.rank)
    ? 'court'
    : card.rank === 'A'
      ? 'ace'
      : 'pip';
  const className = [
    styles.card,
    styles[label.colour],
    spanish ? styles.spanish : '',
    dimmed ? styles.dimmed : '',
    selected ? styles.selected : '',
    trump ? styles.trump : '',
  ]
    .filter(Boolean)
    .join(' ');
  const corner = (extra: string) => (
    <span className={`${styles.corner} ${extra}`} data-part="corner" aria-hidden="true">
      <span className={styles.rank}>{label.rank}</span>
      <Suit card={card} shown={label.suit} spanish={spanish} />
    </span>
  );
  const face = (
    <>
      {corner(styles.topLeft as string)}
      <span className={styles.centre} data-part="centre" data-face={kind} aria-hidden="true">
        <span className={kind === 'ace' ? styles.markBig : styles.mark} data-part="mark">
          <Suit card={card} shown={label.suit} spanish={spanish} />
        </span>
      </span>
      {corner(styles.bottomRight as string)}
    </>
  );
  if (onClick !== undefined) {
    return (
      <button
        type="button"
        className={className}
        aria-label={label.name}
        aria-pressed={selected === undefined ? undefined : selected}
        onClick={onClick}
        disabled={disabled}
      >
        {face}
      </button>
    );
  }
  return (
    <span className={className} role="img" aria-label={label.name}>
      {face}
    </span>
  );
}
