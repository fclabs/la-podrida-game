// VC-1332, VC-1333: readTheme / writeTheme and the independence of the theme and slot keys.
import { describe, expect, it } from 'vitest';
import { readSlot, SLOT_KEY, writeSlot, clearSlot, type GameSlot } from '@/app/_client/slot';
import { readTheme, THEME_KEY, writeTheme } from '@/app/_client/theme';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const throwing = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

const SLOT: GameSlot = { gameId: 'g', seatToken: 't', deck: 'french-52', finished: false };

describe('readTheme (VC-1332)', () => {
  it('uses the key la-podrida:theme', () => {
    expect(THEME_KEY).toBe('la-podrida:theme');
  });

  it.each(['light', 'dark', 'system'] as const)('returns the stored %s', (value) => {
    expect(readTheme(memoryStorage({ [THEME_KEY]: value }))).toBe(value);
  });

  it('returns system for a missing key, "blue", "" and a throwing getItem', () => {
    expect(readTheme(memoryStorage())).toBe('system');
    expect(readTheme(memoryStorage({ [THEME_KEY]: 'blue' }))).toBe('system');
    expect(readTheme(memoryStorage({ [THEME_KEY]: '' }))).toBe('system');
    expect(readTheme(throwing)).toBe('system');
    expect(readTheme(null)).toBe('system');
  });
});

describe('writeTheme', () => {
  it('stores the choice and reports success', () => {
    const s = memoryStorage();
    expect(writeTheme(s, 'dark')).toBe(true);
    expect(s.data.get(THEME_KEY)).toBe('dark');
  });

  it('reports false for missing or throwing storage', () => {
    expect(writeTheme(null, 'dark')).toBe(false);
    expect(writeTheme(throwing, 'dark')).toBe(false);
  });
});

describe('theme and slot keys are independent (VC-1333)', () => {
  it('clearing the slot leaves the theme and writing the theme leaves the slot', () => {
    const s = memoryStorage();
    writeSlot(s, SLOT);
    writeTheme(s, 'dark');
    clearSlot(s);
    expect(readTheme(s)).toBe('dark');
    expect(s.data.has(SLOT_KEY)).toBe(false);

    writeSlot(s, SLOT);
    s.removeItem(THEME_KEY);
    expect(readSlot(s)).toEqual(SLOT);
    expect(readTheme(s)).toBe('system');
  });
});
