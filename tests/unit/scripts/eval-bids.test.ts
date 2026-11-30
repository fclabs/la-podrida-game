// eval-bids (spec 15 VC-1560, VC-1562, VC-1564, FR-1563). Drives `runCli` in process with the
// committed smoke model; no Python.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { pairedDifference, runCli } from '@/scripts/eval-bids';

const SMOKE = 'tests/fixtures/smoke/bid-tree-smoke.json';

function run(args: string[]): { code: number; out: string; err: string } {
  let out = '';
  let err = '';
  const code = runCli(args, { stdout: (t) => (out += t), stderr: (t) => (err += t) });
  return { code, out, err };
}

const LINE = {
  head: /^eval-bids: players 3 {2}games 20 {2}seed-prefix t$/,
  random: /^random: {13}made-bid \d+\.\d% {2}points\/seat\/game -?\d+\.\d$/,
  base: /^baseline-v1-tobid: {2}made-bid \d+\.\d% {2}points\/seat\/game -?\d+\.\d$/,
  tree: /^tree-bid-v1: {8}made-bid \d+\.\d% {2}points\/seat\/game -?\d+\.\d$/,
  diff: /^tree-bid-v1 − baseline-v1-tobid: made-bid [+-]\d+\.\d pp {2}95% CI \[[+-]\d+\.\d, [+-]\d+\.\d\]$/,
};

// Each call plays 3 x 20 games; give slow machines room beyond vitest's 5 s default.
const TIMEOUT = 60_000;

describe('VC-1560 output format and determinism', () => {
  it(
    'prints the five lines of section 7.8 and is identical on a second run',
    () => {
      const args = ['--players', '3', '--games', '20', '--seed-prefix', 't', '--model', SMOKE];
      const first = run(args);
      expect(first.code).toBe(0);
      const lines = first.out.trimEnd().split('\n');
      expect(lines).toHaveLength(5);
      expect(lines[0]).toMatch(LINE.head);
      expect(lines[1]).toMatch(LINE.random);
      expect(lines[2]).toMatch(LINE.base);
      expect(lines[3]).toMatch(LINE.tree);
      expect(lines[4]).toMatch(LINE.diff);
      expect(run(args)).toEqual(first);
    },
    TIMEOUT,
  );
});

describe('VC-1562 usage errors', () => {
  it('rejects --players 2 with one line and exit 1', () => {
    expect(run(['--players', '2'])).toEqual({
      code: 1,
      out: '',
      err: 'eval-bids: --players must be 3..6\n',
    });
  });
});

describe('VC-1564 --model', () => {
  it(
    'a different valid model changes the tree-bid-v1 line only and leaves the file unchanged',
    () => {
      const before = readFileSync(SMOKE, 'utf8');
      const other = JSON.parse(before) as { tree: object; calibration: object };
      other.tree = { feature: [-2], threshold: [-2], left: [-1], right: [-1], value: [0] };
      other.calibration = {};
      const dir = mkdtempSync(path.join(tmpdir(), 'eval-bids-'));
      const otherPath = path.join(dir, 'other.json');
      writeFileSync(otherPath, JSON.stringify(other));
      const base = ['--players', '3', '--games', '20', '--seed-prefix', 't', '--model'];
      const a = run([...base, SMOKE]).out.split('\n');
      const b = run([...base, otherPath]).out.split('\n');
      expect(b[3]).not.toBe(a[3]);
      expect(b[1]).toBe(a[1]);
      expect(b[2]).toBe(a[2]);
      expect(readFileSync(SMOKE, 'utf8')).toBe(before);
    },
    TIMEOUT,
  );

  it('a missing path is a one-line error with exit 1', () => {
    expect(run(['--players', '3', '--model', 'no/such/model.json'])).toEqual({
      code: 1,
      out: '',
      err: 'eval-bids: model not found: no/such/model.json\n',
    });
  });
});

describe('pairedDifference', () => {
  it('is the per-game mean difference +- 1.96 standard errors', () => {
    const d = pairedDifference([0.5, 0.7, 0.6, 0.8], [0.4, 0.4, 0.4, 0.4]);
    expect(d.mean).toBeCloseTo(0.25, 12);
    const diffs = [0.1, 0.3, 0.2, 0.4];
    const sd = Math.sqrt(diffs.reduce((a, x) => a + (x - 0.25) ** 2, 0) / 3);
    expect(d.high - d.mean).toBeCloseTo(1.96 * (sd / 2), 12);
    expect(d.mean - d.low).toBeCloseTo(1.96 * (sd / 2), 12);
  });
  it('has a zero-width interval for a single game', () => {
    const d = pairedDifference([0.6], [0.5]);
    expect(d.low).toBe(d.high);
  });
});
