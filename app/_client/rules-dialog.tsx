'use client';

import { useId, useRef, useState } from 'react';
import { COPY } from './copy';
import { Dialog } from './dialog';
import styles from './rules-dialog.module.css';

/** The secondary rules button and the native dialog with the rules (FR-1341). */
export function RulesDialog() {
  const [open, setOpen] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  return (
    <>
      <button
        ref={opener}
        type="button"
        className="btn-secondary"
        data-part="rules-button"
        onClick={() => setOpen(true)}
      >
        {COPY.rulesButton}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} opener={opener} labelledBy={titleId}>
        <h2 id={titleId}>{COPY.rulesTitle}</h2>
        <div className={styles.rules}>
          {COPY.rulesParagraphs.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </div>
      </Dialog>
    </>
  );
}
