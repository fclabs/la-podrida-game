/** The `localStorage` key of the remembered player name. */
export const NAME_KEY = 'la-podrida:name';

/** The remembered name, or `''` when missing or storage fails. */
export function readName(storage: Pick<Storage, 'getItem'> | null): string {
  try {
    return storage?.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

/** Remembers `name`; never throws. */
export function writeName(storage: Pick<Storage, 'setItem'> | null, name: string): void {
  try {
    storage?.setItem(NAME_KEY, name);
  } catch {
    // Ignored: the name is a convenience only.
  }
}
