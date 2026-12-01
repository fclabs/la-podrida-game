'use client';

import { useEffect, useState } from 'react';
import { COPY } from './copy';
import { useClientDeps } from './deps';
import { ICONS } from './theme-icons';
import { readTheme, type ThemeChoice, writeTheme } from './theme';
import styles from './theme-toggle.module.css';

const OPTIONS: readonly { choice: ThemeChoice; label: string }[] = [
  { choice: 'light', label: COPY.themeLight },
  { choice: 'dark', label: COPY.themeDark },
  { choice: 'system', label: COPY.themeSystem },
];

/** Icon buttons `Claro / Oscuro / Sistema` (FR-1353), named by `aria-label`. First render shows `Sistema`; the stored choice is read after mount (FR-1355). */
export function ThemeToggle() {
  const deps = useClientDeps();
  const [choice, setChoice] = useState<ThemeChoice>('system');

  useEffect(() => {
    setChoice(readTheme(deps.storage()));
  }, [deps]);

  function pick(next: ThemeChoice) {
    setChoice(next);
    document.documentElement.dataset.theme = next;
    // A failed write leaves the choice applied for this page view only (FR-1354).
    writeTheme(deps.storage(), next);
  }

  return (
    <div role="group" aria-label={COPY.themeLabel} className={styles.group}>
      {OPTIONS.map((o) => (
        <button
          key={o.choice}
          type="button"
          className={styles.option}
          aria-label={o.label}
          title={o.label}
          aria-pressed={choice === o.choice}
          onClick={() => pick(o.choice)}
        >
          <svg
            viewBox="0 0 24 24"
            width="22"
            height="22"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            focusable="false"
          >
            {ICONS[o.choice]}
          </svg>
        </button>
      ))}
    </div>
  );
}

/** The page footer: the theme icons at the bottom right. */
export function ThemeFooter() {
  return (
    <footer className={styles.footer}>
      <ThemeToggle />
    </footer>
  );
}
