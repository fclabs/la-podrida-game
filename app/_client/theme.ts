/** The player's theme choice; `system` follows `prefers-color-scheme` (FR-1350). */
export type ThemeChoice = 'light' | 'dark' | 'system';

/** The `localStorage` key of the theme, independent of the game slot (BR-1305). */
export const THEME_KEY = 'la-podrida:theme';

/** Every valid choice, in toggle order. */
export const THEME_CHOICES: readonly ThemeChoice[] = ['light', 'dark', 'system'];

function isThemeChoice(value: unknown): value is ThemeChoice {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** The stored choice, or `system` when the key is missing, invalid or storage fails (FR-1354). */
export function readTheme(storage: Pick<Storage, 'getItem'> | null): ThemeChoice {
  try {
    if (storage === null) return 'system';
    const raw: unknown = storage.getItem(THEME_KEY);
    return isThemeChoice(raw) ? raw : 'system';
  } catch {
    return 'system';
  }
}

/** Stores `choice`; `false` when storage is missing or throws. */
export function writeTheme(storage: Pick<Storage, 'setItem'> | null, choice: ThemeChoice): boolean {
  try {
    if (storage === null) return false;
    storage.setItem(THEME_KEY, choice);
    return true;
  } catch {
    return false;
  }
}
