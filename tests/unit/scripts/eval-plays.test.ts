// eval-plays (spec 17 VC-1750, VC-1754, FR-1751, FR-1753). Drives `runCli` in process.
import { describe, expect, it } from 'vitest';
import { pairedDifference } from '@/scripts/eval-bids';
import { type Cell, compositesFor, runCli, verdict } from '@/scripts/eval-plays';

function run(args: string[]): { code: number; out: string; err: string } {
  let out = '';
  let err = '';
  const code = runCli(args, { stdout: (t) => (out += t), stderr: (t) => (err += t) });
  return { code, out, err };
}

// Masks the last column (decision ms p50/p95), the only clock-dependent text.
const mask = (text: string): string => text.replace(/\d+\.\d\d \/ \d+\.\d\d$/gm, 'T');

const TIMEOUT = 120_000;

describe('VC-1750 interval', () => {
  it('equals mean +- 1.96 sd / sqrt(3) with the sample sd on a hand-checked input', () => {
    // diffs 1, 2, 6 -> mean 3, sum of squares 4 + 1 + 9 = 14, sample variance 7.
    const d = pairedDifference([2, 4, 9], [1, 2, 3]);
    const half = (1.96 * Math.sqrt(7)) / Math.sqrt(3);
    expect(d.mean).toBeCloseTo(3, 12);
    expect(d.low).toBeCloseTo(3 - half, 12);
    expect(d.high).toBeCloseTo(3 + half, 12);
  });
});

describe('VC-1750 arguments', () => {
  it.each([
    [['--players', '7']],
    [['--players', '2']],
    [['--games', '0']],
    [['--games', '1.5']],
    [['--preset', 'nope']],
    [['--bogus', '1']],
  ])('%j prints one stderr line, exit 1, nothing on stdout', (args) => {
    const r = run(args);
    expect(r.code).toBe(1);
    expect(r.out).toBe('');
    expect(r.err.endsWith('\n')).toBe(true);
    expect(r.err.trimEnd().split('\n')).toHaveLength(1);
    expect(r.err).toMatch(/^eval-plays: /);
  });
});

describe('VC-1750 output and VC-1754 determinism', () => {
  it(
    'prints both preset blocks in fixed order, then the verdicts; identical after masking time',
    () => {
      const args = ['--players', '3', '--games', '4', '--seed-prefix', 's'];
      const first = run(args);
      expect(first.code).toBe(0);
      const lines = first.out.trimEnd().split('\n');
      expect(lines[0]).toBe(
        'preset: argentina-fidepo  players: 3  games: 4  baseline: tree-bid-v1+to-bid-v1',
      );
      expect(lines[1]).toMatch(
        /^composite {17}made-bid {3}pts\/seat\/game {3}made-bid diff \(95% CI\) {4}points diff \(95% CI\) {6}decision ms p50\/p95$/,
      );
      expect(lines[2]).toMatch(
        /^tree-bid-v1\+to-bid-v1 {5}\d+\.\d %\s+-?\d+\.\d\s+—\s+—\s+\d+\.\d\d \/ \d+\.\d\d$/,
      );
      expect(lines[3]).toMatch(
        /^tree-bid-v1\+plan-play-v1 {2}\d+\.\d %\s+-?\d+\.\d\s+[+-]\d+\.\d pp \[[+-]\d+\.\d, [+-]\d+\.\d\]\s+[+-]\d+\.\d \[[+-]\d+\.\d, [+-]\d+\.\d\]\s+\d+\.\d\d \/ \d+\.\d\d$/,
      );
      expect(lines[5]).toBe(
        'preset: spain-ludoteka  players: 3  games: 4  baseline: random+to-bid-v1',
      );
      expect(lines[7]).toMatch(/^random\+to-bid-v1 /);
      expect(lines[8]).toMatch(/^random\+plan-play-v1 /);
      expect(lines[10]).toBe('gate: not evaluated (partial run)');
      expect(lines[11]).toBe('FR-1753 (5 players made-bid diff >= +1.5 pp): not evaluated');
      const second = run(args);
      expect(mask(second.out)).toBe(mask(first.out));
    },
    TIMEOUT,
  );
});

describe('FR-1751 and FR-1753 verdict', () => {
  const iv = (mean: number, low: number) => ({ mean, low, high: mean + (mean - low) });
  const cell = (players: number, made: number, pointsLow: number): Cell =>
    ({
      preset: 'argentina-fidepo',
      players,
      games: 1,
      madeDiff: iv(made, made - 0.01),
      pointsDiff: iv(1, pointsLow),
    }) as Cell;

  it('is met when every count has lower end > 0 and made-bid diff >= 0', () => {
    const cells = [3, 4, 5, 6].map((n) => cell(n, 0.02, 0.5));
    expect(verdict(cells)).toEqual([
      'gate: met (FR-1751)',
      'FR-1753 (5 players made-bid diff >= +1.5 pp): met (+2.0 pp)',
    ]);
  });
  it('fails on a lower end of 0 or a negative made-bid difference, and names the count', () => {
    const cells = [cell(3, 0.02, 0), cell(4, -0.001, 0.5), cell(5, 0.01, 0.5), cell(6, 0.02, 0.5)];
    expect(verdict(cells)).toEqual([
      'gate: not met (FR-1751; failing: 3p, 4p)',
      'FR-1753 (5 players made-bid diff >= +1.5 pp): not met (+1.0 pp)',
    ]);
  });
});

describe('--bid selects the argentina-fidepo bid model', () => {
  it.each([[['--bid', 'nope']], [['--bid', 'tree-bid-v1+plan-play-v1']], [['--bid', '']]])(
    '%j prints one stderr line, exit 1, nothing on stdout',
    (args) => {
      const r = run(args);
      expect(r.code).toBe(1);
      expect(r.out).toBe('');
      expect(r.err.trimEnd().split('\n')).toHaveLength(1);
      expect(r.err).toMatch(/^eval-plays: /);
    },
  );

  it(
    'tree-bid-v2 composites head the block and tag the verdict lines; the default is unchanged',
    () => {
      const base = ['--preset', 'argentina-fidepo', '--players', '3', '--games', '2'];
      const v2 = run([...base, '--bid', 'tree-bid-v2']);
      expect(v2.code).toBe(0);
      const lines = v2.out.trimEnd().split('\n');
      expect(lines[0]).toBe(
        'preset: argentina-fidepo  players: 3  games: 2  baseline: tree-bid-v2+to-bid-v1',
      );
      expect(lines[2]).toMatch(/^tree-bid-v2\+to-bid-v1 /);
      expect(lines[3]).toMatch(/^tree-bid-v2\+plan-play-v1 /);
      expect(lines.at(-2)).toBe('gate: not evaluated (partial run) [bid: tree-bid-v2]');
      const explicit = run([...base, '--bid', 'tree-bid-v1']);
      const implicit = run(base);
      expect(mask(explicit.out)).toBe(mask(implicit.out));
      expect(implicit.out).toContain('baseline: tree-bid-v1+to-bid-v1');
    },
    TIMEOUT,
  );
});

describe('spec 19 pair, ablations and ESS (VC-1910, VC-1912, VC-1913)', () => {
  const iv = (mean: number, low: number) => ({ mean, low, high: mean + (mean - low) });
  const cell = (players: number, made: number, pointsLow: number): Cell =>
    ({
      preset: 'argentina-fidepo',
      players,
      games: 1,
      madeDiff: iv(made, made - 0.01),
      pointsDiff: iv(1, pointsLow),
    }) as Cell;
  const pair = { baseline: 'plan-play-v1', candidate: 'plan-play-v2' };

  it('compositesFor builds the named pair; Spain keeps random', () => {
    expect(
      compositesFor('argentina-fidepo', 'tree-bid-v3', 'plan-play-v1', 'plan-play-v2'),
    ).toEqual({
      baseline: 'tree-bid-v3+plan-play-v1',
      candidate: 'tree-bid-v3+plan-play-v2',
    });
    expect(compositesFor('spain-ludoteka', 'tree-bid-v3', 'plan-play-v1', 'plan-play-v2')).toEqual({
      baseline: 'random+plan-play-v1',
      candidate: 'random+plan-play-v2',
    });
    expect(compositesFor('argentina-fidepo')).toEqual({
      baseline: 'tree-bid-v1+to-bid-v1',
      candidate: 'tree-bid-v1+plan-play-v1',
    });
  });

  it('non-default pair reads FR-1906, has no FR-1753 line, keeps the bid suffix', () => {
    const met = [3, 4, 5, 6].map((n) => cell(n, 0.02, 0.5));
    expect(verdict(met, 'tree-bid-v3', pair)).toEqual(['gate: met (FR-1906) [bid: tree-bid-v3]']);
    const bad = [cell(3, 0.02, 0), cell(4, -0.001, 0.5), cell(5, 0.01, 0.5), cell(6, 0.02, 0.5)];
    expect(verdict(bad, 'tree-bid-v1', pair)).toEqual(['gate: not met (FR-1906; failing: 3p, 4p)']);
    expect(verdict([cell(4, 0.02, 0.5)], 'tree-bid-v1', pair)).toEqual([
      'gate: not evaluated (partial run)',
    ]);
    expect(verdict(met, 'tree-bid-v1', { ...pair, ablate: 'rules' })).toEqual([
      'gate: not evaluated (ablation)',
    ]);
  });

  it.each([
    [['--baseline', 'nope'], 'eval-plays: unknown play policy nope\n'],
    [['--candidate', 'plan-play-v3'], 'eval-plays: unknown play policy plan-play-v3\n'],
    [
      ['--ablate', 'both', '--candidate', 'plan-play-v2'],
      'eval-plays: --ablate must be rules or weights and needs --candidate plan-play-v2\n',
    ],
    [
      ['--ablate', 'rules', '--candidate', 'plan-play-v1'],
      'eval-plays: --ablate must be rules or weights and needs --candidate plan-play-v2\n',
    ],
    [
      ['--ablate', 'rules'],
      'eval-plays: --ablate must be rules or weights and needs --candidate plan-play-v2\n',
    ],
  ])('%j prints its message, exit 1, nothing on stdout, no game played', (args, message) => {
    const r = run(args);
    expect(r.code).toBe(1);
    expect(r.out).toBe('');
    expect(r.err).toBe(message);
  });

  it(
    'baseline equal to candidate: both rates, interval containing 0, gate not met (FR-1906)',
    () => {
      const r = run([
        '--preset',
        'argentina-fidepo',
        '--players',
        '3',
        '--games',
        '2',
        '--seed-prefix',
        's',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'plan-play-v1',
      ]);
      expect(r.code).toBe(0);
      const lines = r.out.trimEnd().split('\n');
      expect(lines[0]).toBe(
        'preset: argentina-fidepo  players: 3  games: 2  baseline: tree-bid-v1+plan-play-v1',
      );
      expect(lines[2]).toMatch(/^tree-bid-v1\+plan-play-v1 .*\d+\.\d\d \/ \d+\.\d\d$/);
      expect(lines[3]).toMatch(/\+0\.0 pp \[\+0\.0, \+0\.0\]\s+\+0\.0 \[\+0\.0, \+0\.0\]\s+\d/);
      // Partial run (3 players only); the criterion itself is covered by the verdict tests.
      expect(lines.at(-1)).toBe('gate: not evaluated (partial run)');
      expect(r.out).not.toContain('FR-1753');
      expect(r.out).not.toContain('ess:');
    },
    TIMEOUT,
  );

  it(
    'candidate plan-play-v2 prints the gate line then ess; --players 4 is a partial run',
    () => {
      const r = run([
        '--preset',
        'argentina-fidepo',
        '--players',
        '4',
        '--games',
        '1',
        '--seed-prefix',
        's',
        '--bid',
        'tree-bid-v3',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'plan-play-v2',
      ]);
      expect(r.code).toBe(0);
      const lines = r.out.trimEnd().split('\n');
      expect(lines[0]).toBe(
        'preset: argentina-fidepo  players: 4  games: 1  baseline: tree-bid-v3+plan-play-v1',
      );
      expect(lines[3]).toMatch(/^tree-bid-v3\+plan-play-v2 /);
      expect(lines.at(-2)).toBe('gate: not evaluated (partial run) [bid: tree-bid-v3]');
      expect(lines.at(-1)).toMatch(/^ess: \d+\.\d$/);
    },
    TIMEOUT,
  );

  it.each([
    ['rules', /^ess: \d+\.\d$/],
    ['weights', /^ess: n\/a$/],
  ])(
    '--ablate %s prints gate not evaluated (ablation) and an ess line',
    (ablate, essRe) => {
      const r = run([
        '--preset',
        'argentina-fidepo',
        '--players',
        '3',
        '--games',
        '1',
        '--seed-prefix',
        's',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'plan-play-v2',
        '--ablate',
        ablate,
      ]);
      expect(r.code).toBe(0);
      const lines = r.out.trimEnd().split('\n');
      expect(lines[0]).toContain(`  ablate: ${ablate}`);
      expect(lines.at(-2)).toBe('gate: not evaluated (ablation)');
      expect(lines.at(-1)).toMatch(essRe);
    },
    TIMEOUT,
  );
});
