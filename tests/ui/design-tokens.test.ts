// VC-1349 / VC-1350: both palettes of app/globals.css define every token; disabled tokens differ
// from the accent; text and mark pairs meet NFR-1302.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const CSS = fs.readFileSync(path.resolve(__dirname, '../../app/globals.css'), 'utf8');

const TOKENS = [
  '--bg',
  '--surface',
  '--text',
  '--muted',
  '--border',
  '--accent',
  '--accent-text',
  '--danger',
  '--highlight',
  '--leader',
  '--leader-edge',
  '--felt',
  '--felt-edge',
  '--card-face',
  '--card-back',
  '--shadow',
  '--disabled-bg',
  '--disabled-text',
  '--card-red',
  '--card-black',
  '--card-oros',
  '--card-copas',
  '--card-espadas',
  '--card-bastos',
];

/** Declarations of the first block that starts at `header` (no nested braces expected). */
function declsAfter(header: string): Record<string, string> {
  const start = CSS.indexOf(header);
  if (start < 0) throw new Error(`no block ${header}`);
  const open = CSS.indexOf('{', start);
  const close = CSS.indexOf('}', open);
  const out: Record<string, string> = {};
  for (const m of CSS.slice(open + 1, close).matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    out[m[1] as string] = (m[2] as string).trim();
  }
  return out;
}

const light = declsAfter(':root {');
const darkSystem = declsAfter(":root:not([data-theme='light'])");
const darkForced = declsAfter(":root[data-theme='dark']");
// Suit colours are defined once (the card face is light in both themes) and inherited by dark.
const dark = { ...light, ...darkForced };

const PALETTES: [string, Record<string, string>][] = [
  ['light', light],
  ['dark (forced)', dark],
  ['dark (system)', { ...light, ...darkSystem }],
];

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] as number) + 0.7152 * (ch[1] as number) + 0.0722 * (ch[2] as number);
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('design tokens (VC-1349)', () => {
  it.each(PALETTES)('%s palette defines every token', (_n, p) => {
    for (const t of TOKENS) expect(p[t], t).toBeTruthy();
  });

  it('light and dark palettes define the themed tokens themselves', () => {
    const themed = TOKENS.filter(
      (t) => !t.startsWith('--card-') || t === '--card-face' || t === '--card-back',
    );
    for (const t of themed) {
      expect(light[t], `light ${t}`).toBeTruthy();
      expect(darkForced[t], `dark ${t}`).toBeTruthy();
      expect(darkSystem[t], `dark system ${t}`).toBeTruthy();
    }
  });

  it('the system dark palette equals the forced dark palette', () => {
    expect(darkSystem).toEqual(darkForced);
  });

  it.each(PALETTES)('%s: disabled tokens differ from accent', (_n, p) => {
    expect(p['--disabled-bg']).not.toBe(p['--accent']);
    expect(p['--disabled-text']).not.toBe(p['--accent-text']);
  });

  it('the card face stays light in both themes', () => {
    expect(luminance(dark['--card-face'] as string)).toBeGreaterThan(0.8);
    expect(luminance(light['--card-face'] as string)).toBeGreaterThan(0.8);
  });

  it('the felt is darker in the dark theme', () => {
    expect(luminance(dark['--felt'] as string)).toBeLessThan(luminance(light['--felt'] as string));
  });
});

const TEXT_PAIRS: [string, string][] = [
  ['--text', '--bg'],
  ['--text', '--surface'],
  ['--muted', '--bg'],
  ['--muted', '--surface'],
  ['--accent-text', '--accent'],
  ['--danger', '--bg'],
  ['--danger', '--surface'],
  ['--text', '--highlight'],
];
const MARKS = [
  '--card-red',
  '--card-black',
  '--card-oros',
  '--card-copas',
  '--card-espadas',
  '--card-bastos',
];
const UI_PAIRS: [string, string][] = [
  ['--border', '--bg'],
  ['--border', '--surface'],
  ['--accent', '--bg'],
  ['--accent', '--surface'],
  ['--felt-edge', '--bg'],
];

describe('contrast (VC-1350, NFR-1302)', () => {
  describe.each(PALETTES)('%s palette', (_n, p) => {
    it.each(TEXT_PAIRS)('text %s on %s is at least 4.5:1', (fg, bg) => {
      expect(contrast(p[fg] as string, p[bg] as string)).toBeGreaterThanOrEqual(4.5);
    });
    it.each(MARKS)('card mark %s on the card face is at least 4.5:1', (mark) => {
      expect(contrast(p[mark] as string, p['--card-face'] as string)).toBeGreaterThanOrEqual(4.5);
    });
    it.each(UI_PAIRS)('%s against %s is at least 3:1', (fg, bg) => {
      expect(contrast(p[fg] as string, p[bg] as string)).toBeGreaterThanOrEqual(3);
    });
  });
});
