// VC-1343 and VC-1348 (first half): no <img>, no image url(), no new dependency, no
// matchMedia / innerWidth / resize in app/_client.
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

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

  it('uses no matchMedia, innerWidth or resize listener under app/_client', () => {
    for (const f of files(path.join(APP, '_client'), /\.(ts|tsx)$/)) {
      const src = fs.readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/matchMedia|innerWidth/);
      expect(src, f).not.toMatch(/['"]resize['"]|onresize/i);
    }
  });
});
