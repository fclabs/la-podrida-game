// Governance checks for the bid model (spec 15 BR-1505, BR-1506, BR-1509, NFR-1504; VC-1566).
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

/** `src/config.ts` names `.data/` as the default FILE_STORE_DIR of the game store (spec 06), not the datasets. */
const DATA_DIR_ALLOWED = [
  'src/config.ts',
  // Developer tool (spec 20): writes the git-ignored scratch parity file `.data/play-feature-seed.json`; not app code.
  'scripts/make-play-feature-seed.ts',
];

/** Every .ts/.tsx file under `dir` (relative to the repo root), skipping `skip` prefixes. */
function sources(dir: string, skip: string[] = []): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (skip.some((s) => rel === s || rel.startsWith(`${s}/`))) continue;
    const abs = join(ROOT, rel);
    if (statSync(abs).isDirectory()) out.push(...sources(rel, skip));
    else if (/\.(ts|tsx|mjs|js)$/.test(name)) out.push(rel);
  }
  return out;
}

const git = (...args: string[]): string =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

describe('VC-1566 the app never reaches the ML tooling or the data directory', () => {
  const files = ['src', 'app', 'scripts'].flatMap((d) => sources(d, ['scripts/datagen']));

  it('scans a non-trivial set of files', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it('finds no reference to ml/, a python child process, or .data', () => {
    const offenders: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(ROOT, file), 'utf8');
      if (/['"`/]ml\//.test(text)) offenders.push(`${file}: ml/`);
      if (/child_process/.test(text) && /python|uv run/i.test(text)) {
        offenders.push(`${file}: child_process with python`);
      }
      // The `.data` directory as a path, not a property access such as `result.data`.
      if (/(^|[\s'"`/(])\.data[/'"`]/m.test(text) && !DATA_DIR_ALLOWED.includes(file)) {
        offenders.push(`${file}: .data`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('VC-1566 tracked files', () => {
  it('.data is git-ignored', () => {
    expect(git('check-ignore', '.data/x').trim()).toBe('.data/x');
  });

  it('the model and both fixtures are tracked or staged for commit', () => {
    const tracked = git('ls-files', '--cached').split('\n');
    for (const path of [
      'src/players/models/bid-tree-v1.json',
      'tests/fixtures/bid-features.json',
      'tests/fixtures/bid-tree-predictions.json',
    ]) {
      expect(tracked).toContain(path);
    }
  });
});

describe('VC-1566 model provenance and Python constraints', () => {
  it('trained_on lists the run ids and the library versions', () => {
    const model = JSON.parse(
      readFileSync(join(ROOT, 'src/players/models/bid-tree-v1.json'), 'utf8'),
    );
    const trainedOn = model.trained_on as Record<string, unknown>;
    expect(trainedOn.runs).toEqual(['bid-3p', 'bid-4p', 'bid-5p', 'bid-6p']);
    expect(String(trainedOn.sklearn)).toMatch(/^1\.7\./);
    expect(String(trainedOn.numpy)).toMatch(/^\d+\.\d+/);
  });

  it('pyproject.toml pins Python 3.14 and the scikit-learn minor, and uv.lock is committed', () => {
    const toml = readFileSync(join(ROOT, 'ml/bid-model/pyproject.toml'), 'utf8');
    expect(toml).toMatch(/requires-python\s*=\s*">=3\.14,<3\.15"/);
    expect(toml).toMatch(/scikit-learn~=1\.7/);
    expect(git('ls-files', 'ml/bid-model/uv.lock').trim()).toBe('ml/bid-model/uv.lock');
  });
});
