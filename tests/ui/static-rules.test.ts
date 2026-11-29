// VC-1343 and VC-1348: no <img>, no image url(), no new dependency, no matchMedia / innerWidth /
// resize in app/_client, and no user-visible Spanish literal outside copy.ts in the listed files.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { COPY } from '@/app/_client/copy';

const ROOT = path.resolve(__dirname, '../..');
const APP = path.join(ROOT, 'app');

function files(dir: string, ext: RegExp): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...files(full, ext));
    else if (ext.test(e.name)) out.push(full);
  }
  return out;
}

// Baseline `dependencies` of package.json at the start of phase 13 (BR-1304).
const BASELINE_DEPENDENCIES = [
  '@noble/hashes',
  '@vercel/blob',
  'next',
  'react',
  'react-dom',
  'zod',
];

describe('static rules', () => {
  it('has no <img in app tsx files', () => {
    for (const f of files(APP, /\.tsx$/))
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/<img[\s>/]/);
  });

  it('has no url() to an image file in app css', () => {
    for (const f of files(APP, /\.css$/)) {
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(
        /url\([^)]*\.(png|jpe?g|gif|svg|webp|avif|ico|bmp)/i,
      );
    }
  });

  it('adds no dependency', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies).sort()).toEqual([...BASELINE_DEPENDENCIES].sort());
  });

  // NFR-1306: the animation keyframes change only transform and opacity; the reduced-motion
  // query removes the animations (FR-1363).
  it('keyframes list only transform and opacity', () => {
    let count = 0;
    for (const f of files(APP, /\.css$/)) {
      const css = fs.readFileSync(f, 'utf8');
      for (const m of css.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
        count += 1;
        let depth = 1;
        let i = (m.index ?? 0) + m[0].length;
        const start = i;
        while (depth > 0 && i < css.length) {
          if (css[i] === '{') depth += 1;
          else if (css[i] === '}') depth -= 1;
          i += 1;
        }
        const body = css.slice(start, i - 1);
        const props = [...body.matchAll(/([\w-]+)\s*:/g)].map((p) => p[1]);
        expect(props.length, `${f} ${m[1]}`).toBeGreaterThan(0);
        for (const prop of props)
          expect(['transform', 'opacity'], `${f} ${m[1]} uses ${prop}`).toContain(prop);
      }
    }
    expect(count).toBeGreaterThanOrEqual(2);
  });

  it('animation durations are within the spec limits and reduced motion disables them', () => {
    const pile = fs.readFileSync(path.join(APP, '_client/trick-pile.module.css'), 'utf8');
    const seat = fs.readFileSync(path.join(APP, '_client/seat.module.css'), 'utf8');
    const ms = (css: string, name: string): number =>
      Number(new RegExp(`animation:[^;]*${name}\\)?\\s+(\\d+)ms`).exec(css)?.[1]);
    expect(ms(pile, 'pileEnter')).toBeLessThanOrEqual(400);
    expect(ms(seat, 'bidPop')).toBeLessThanOrEqual(300);
    const globals = fs.readFileSync(path.join(APP, 'globals.css'), 'utf8');
    expect(globals).toMatch(/@media \(prefers-reduced-motion: reduce\)[^]*animation: none/);
  });

  it('uses no matchMedia, innerWidth or resize listener under app/_client', () => {
    for (const f of files(path.join(APP, '_client'), /\.(ts|tsx)$/)) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/matchMedia|innerWidth/);
      expect(src, f).not.toMatch(/['"]resize['"]|onresize/i);
    }
  });
});

// Redesign component files (spec 13) checked for literal Spanish text (BR-1306, VC-1348 second
// half). Each iteration adds the files it creates or rewrites here.
const LITERAL_TEXT_FILES = [
  'app/_client/theme.ts',
  'app/_client/theme-toggle.tsx',
  'app/_client/card-view.tsx',
  'app/_client/card-back.tsx',
  'app/_client/hand.tsx',
  'app/_client/bid-bar.tsx',
  'app/_client/bid-options.ts',
  'app/_client/seat.tsx',
  'app/_client/table.tsx',
  'app/_client/seat-layout.ts',
  'app/_client/trick-pile.tsx',
  'app/_client/dialog.tsx',
  'app/_client/last-trick-dialog.tsx',
  'app/_client/logo.tsx',
  'app/_client/rules-dialog.tsx',
  'app/_client/new-game-page.tsx',
  'app/_client/game-over.tsx',
  'app/_client/score-sheet.tsx',
  'app/_client/banner.tsx',
  'app/_client/notice.tsx',
  'app/_client/game-page.tsx',
];

function copyTexts(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (typeof value === 'object' && value !== null) {
    for (const v of Object.values(value)) copyTexts(v, out);
  }
  return out;
}

/** The user-visible literals a source file declares: JSX text, text attributes, accented strings. */
function visibleLiterals(src: string): string[] {
  const found: string[] = [];
  for (const m of src.matchAll(/>([^<>{}=;]*[A-Za-zÀ-ÿ][^<>{}=;]*)</g))
    found.push((m[1] as string).trim());
  for (const m of src.matchAll(/\b(?:aria-label|title|alt|placeholder)="([^"]*)"/g))
    found.push(m[1] as string);
  for (const m of src.matchAll(/(['"`])((?:(?!\1)[^\\\n])*)\1/g)) {
    const text = m[2] as string;
    if (/[À-ÿ¿¡…]/.test(text)) found.push(text);
  }
  return found.filter((t) => t !== '');
}

describe('literal Spanish text (BR-1306)', () => {
  const texts = copyTexts(COPY).filter((t) => t.length >= 3);

  it.each(LITERAL_TEXT_FILES)('%s has no user-visible literal outside copy.ts', (file) => {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(visibleLiterals(src), file).toEqual([]);
    for (const t of texts) {
      expect(src.includes(`'${t}'`) || src.includes(`"${t}"`), `${file} repeats "${t}"`).toBe(
        false,
      );
    }
  });
});
