'use client';

import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
import { COPY } from './copy';
import styles from './dialog.module.css';

interface DialogProps {
  /** The dialog is mounted only while open, so the closed page carries no extra controls. */
  open: boolean;
  /** Called from the dialog's `close` event (Escape, `Cerrar` or `close()`): the owner sets `open` false. */
  onClose: () => void;
  /** The button that opened the dialog; it gets the focus back in the `close` event (BR-1309). */
  opener: RefObject<HTMLElement | null>;
  /** Id of the heading that names the dialog. */
  labelledBy: string;
  children: ReactNode;
}

/**
 * A thin wrapper around the native `<dialog>` (BR-1309): opened with `showModal()`, which gives the
 * focus trap and `Escape`. It adds a tertiary `Cerrar` button and restores focus to `opener` in the
 * `close` event. `showModal` is called through optional chaining so jsdom (which lacks it) renders.
 */
export function Dialog({ open, onClose, opener, labelledBy, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (open && el !== null && !el.open) el.showModal?.();
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-labelledby={labelledBy}
      onClose={() => {
        opener.current?.focus();
        onClose();
      }}
    >
      {children}
      <button
        type="button"
        className={`btn-tertiary ${styles.close}`}
        onClick={() => {
          const el = ref.current;
          if (el !== null && typeof el.close === 'function') el.close();
          else {
            opener.current?.focus();
            onClose();
          }
        }}
      >
        {COPY.close}
      </button>
    </dialog>
  );
}
