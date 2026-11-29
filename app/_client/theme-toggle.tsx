'use client';

import { useEffect, useState } from 'react';
import { COPY } from './copy';
import { useClientDeps } from './deps';
import { readTheme, type ThemeChoice, writeTheme } from './theme';
import styles from './theme-toggle.module.css';

const OPTIONS: readonly { choice: ThemeChoice; label: string }[] = [
  { choice: 'light', label: COPY.themeLight },
  { choice: 'dark', label: COPY.themeDark },
  { choice: 'system', label: COPY.themeSystem },
];

/** `Claro / Oscuro / Sistema` (FR-1353). First render shows `Sistema`; the stored choice is read after mount (FR-1355). */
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
          aria-pressed={choice === o.choice}
          onClick={() => pick(o.choice)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
