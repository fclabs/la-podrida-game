import styles from './card-back.module.css';

interface CardBackProps {
  /** Extra class from the parent for placement; the size always follows the card tokens. */
  className?: string;
  /** Render an empty slot (white outline, table-colored fill) instead of a card, e.g. an exhausted deck. */
  empty?: boolean;
}

/** A face-down card (FR-1314): a patterned back with no rank or suit, decorative only. */
export function CardBack({ className, empty = false }: CardBackProps) {
  const base = empty ? styles.empty : styles.back;
  return (
    <span
      className={className === undefined ? base : `${base} ${className}`}
      aria-hidden="true"
    />
  );
}
