import { COPY } from './copy';
import styles from './logo.module.css';

/** The mark (inline SVG), the wordmark and the tagline on a felt-coloured band (FR-1340). */
export function Logo() {
  return (
    <div className={styles.band} data-part="logo">
      <svg
        className={styles.mark}
        viewBox="0 0 48 48"
        width="48"
        height="48"
        aria-hidden="true"
        focusable="false"
      >
        <rect x="8" y="4" width="26" height="38" rx="4" fill="#ffffff" stroke="#0f3d2b" />
        <rect
          x="16"
          y="6"
          width="26"
          height="38"
          rx="4"
          fill="#ffffff"
          stroke="#0f3d2b"
          transform="rotate(10 29 25)"
        />
        <path
          d="M29 14c-3 4-8 6-8 11 0 3 2 5 5 5 1 0 2 0 3-1-.3 2-1 4-2 5h4c-1-1-1.7-3-2-5 1 1 2 1 3 1 3 0 5-2 5-5 0-5-5-7-8-11z"
          fill="#0f3d2b"
          transform="rotate(10 29 25)"
        />
      </svg>
      <div className={styles.text}>
        <h1 className={styles.wordmark}>{COPY.title}</h1>
        <p className={styles.tagline}>{COPY.tagline}</p>
      </div>
    </div>
  );
}
