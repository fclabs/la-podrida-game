import styles from './card-back.module.css';

interface CardBackProps {
  /** Extra class from the parent for placement; the size always follows the card tokens. */
  className?: string;
}

/** A face-down card (FR-1314): a patterned back with no rank or suit, decorative only. */
export function CardBack({ className }: CardBackProps) {
  return (
    <span
      className={className === undefined ? styles.back : `${styles.back} ${className}`}
      aria-hidden="true"
    />
  );
}
