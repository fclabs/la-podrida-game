// jsdom has no `HTMLDialogElement.showModal` / `close`: install stubs that behave like the native
// ones (set `open`, fire `close` on `close()`), and record the calls. Call `restore()` afterwards.
import { vi } from 'vitest';

export function stubDialog() {
  const proto = HTMLDialogElement.prototype as unknown as Record<string, unknown>;
  const had = { showModal: proto.showModal, close: proto.close };
  const showModal = vi.fn(function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  });
  const close = vi.fn(function (this: HTMLDialogElement) {
    this.removeAttribute('open');
    this.dispatchEvent(new Event('close'));
  });
  proto.showModal = showModal;
  proto.close = close;
  return {
    showModal,
    close,
    restore() {
      proto.showModal = had.showModal;
      proto.close = had.close;
    },
  };
}
