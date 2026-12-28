// eval-plays (spec 17 VC-1750, VC-1754, FR-1751, FR-1753). Drives `runCli` in process.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pairedDifference } from '@/scripts/eval-bids';
import {
  type Cell,
  compositesFor,
  headToHeadVerdict,
  parseSixPlayerP95,
  runCli,
  verdict,
} from '@/scripts/eval-plays';
import { getPreset } from '@/src/domain/presets';
import { createGame } from '@/src/engine/engine';
import { createPlayers } from '@/src/players/registry';
import { evaluate } from '@/src/score/score-engine';
import { runAiLoop } from '@/src/service/ai-loop';

async function run(
  args: string[],
  deps?: Parameters<typeof runCli>[2],
): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await runCli(args, { stdout: (t) => (out += t), stderr: (t) => (err += t) }, deps);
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
  ])('%j prints one stderr line, exit 1, nothing on stdout', async (args) => {
    const r = await run(args);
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
    async () => {
      const args = ['--players', '3', '--games', '4', '--seed-prefix', 's'];
      const first = await run(args);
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
      const second = await run(args);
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
    async (args) => {
      const r = await run(args);
      expect(r.code).toBe(1);
      expect(r.out).toBe('');
      expect(r.err.trimEnd().split('\n')).toHaveLength(1);
      expect(r.err).toMatch(/^eval-plays: /);
    },
  );

  it(
    'tree-bid-v2 composites head the block and tag the verdict lines; the default is unchanged',
    async () => {
      const base = ['--preset', 'argentina-fidepo', '--players', '3', '--games', '2'];
      const v2 = await run([...base, '--bid', 'tree-bid-v2']);
      expect(v2.code).toBe(0);
      const lines = v2.out.trimEnd().split('\n');
      expect(lines[0]).toBe(
        'preset: argentina-fidepo  players: 3  games: 2  baseline: tree-bid-v2+to-bid-v1',
      );
      expect(lines[2]).toMatch(/^tree-bid-v2\+to-bid-v1 /);
      expect(lines[3]).toMatch(/^tree-bid-v2\+plan-play-v1 /);
      expect(lines.at(-2)).toBe('gate: not evaluated (partial run) [bid: tree-bid-v2]');
      const explicit = await run([...base, '--bid', 'tree-bid-v1']);
      const implicit = await run(base);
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
    [['--candidate', 'plan-play-v9'], 'eval-plays: unknown play policy plan-play-v9\n'],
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
  ])('%j prints its message, exit 1, nothing on stdout, no game played', async (args, message) => {
    const r = await run(args);
    expect(r.code).toBe(1);
    expect(r.out).toBe('');
    expect(r.err).toBe(message);
  });

  it(
    'baseline equal to candidate: both rates, interval containing 0, gate not met (FR-1906)',
    async () => {
      const r = await run([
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
    async () => {
      const r = await run([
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
    async (ablate, essRe) => {
      const r = await run([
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

describe('spec 20 split-play candidates (VC-2015, VC-2016, VC-2017, VC-2027, FR-2040..2042)', () => {
  const iv = (mean: number, low: number) => ({ mean, low, high: mean + (mean - low) });
  const cell = (players: number, made: number, pointsLow: number): Cell =>
    ({
      preset: 'argentina-fidepo',
      players,
      games: 1,
      madeDiff: iv(made, made - 0.01),
      pointsDiff: iv(1, pointsLow),
    }) as Cell;
  const split = { baseline: 'plan-play-v1', candidate: 'split-play-v1' };
  const base = ['--preset', 'argentina-fidepo', '--players', '3', '--bid', 'tree-bid-v3'];
  const REGIME =
    /^(no-)?trump hands: points\/seat\/hand diff \(95% CI\) [+-]\d+\.\d\d \[[+-]\d+\.\d\d, [+-]\d+\.\d\d\]$/;

  it(
    'plan-play-v2 output is byte-identical to its pre-iteration output (VC-2015, timing masked)',
    async () => {
      const r = await run([...base, '--games', '20', '--candidate', 'plan-play-v2']);
      expect(r.code).toBe(0);
      // Captured before this iteration's change (20 games, seed prefix eval-plays).
      expect(mask(r.out)).toBe(
        [
          'preset: argentina-fidepo  players: 3  games: 20  baseline: tree-bid-v3+to-bid-v1',
          'composite                 made-bid   pts/seat/game   made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95',
          'tree-bid-v3+to-bid-v1     45.2 %     265.8           —                         —                         T',
          'tree-bid-v3+plan-play-v2  48.0 %     275.7           +2.8 pp [+0.0, +5.6]      +9.8 [+0.1, +19.6]        T',
          '',
          'gate: not evaluated (partial run) [bid: tree-bid-v3]',
          'ess: 17.1',
          '',
        ].join('\n'),
      );
    },
    TIMEOUT,
  );

  it(
    'split candidate prints both regime lines after the candidate row; deterministic; no regime lines for plan-play-v1',
    async () => {
      const args = [
        ...base,
        '--games',
        '4',
        '--seed-prefix',
        's',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'split-play-v1',
      ];
      const first = await run(args);
      expect(first.code).toBe(0);
      const lines = first.out.trimEnd().split('\n');
      expect(lines[3]).toMatch(/^tree-bid-v3\+split-play-v1 /);
      expect(lines[4]).toMatch(/^trump hands: /);
      expect(lines[4]).toMatch(REGIME);
      expect(lines[5]).toMatch(/^no-trump hands: /);
      expect(lines[5]).toMatch(REGIME);
      expect(lines[6]).toBe('');
      expect(lines[7]).toBe('gate: not evaluated (partial run) [bid: tree-bid-v3]');
      expect(mask((await run(args)).out)).toBe(mask(first.out));
      const plain = await run([...base, '--games', '2', '--candidate', 'plan-play-v1']);
      expect(plain.out).not.toContain('hands:');
    },
    TIMEOUT,
  );

  it(
    'VC-2027 leg: shipped models, 20 games, default baseline, exit 0',
    async () => {
      const r = await run([...base, '--games', '20', '--candidate', 'split-play-v1']);
      expect(r.code).toBe(0);
      const lines = r.out.trimEnd().split('\n');
      expect(lines.filter((l) => REGIME.test(l))).toHaveLength(2);
      expect(lines.at(-1)).toBe('gate: not evaluated (partial run) [bid: tree-bid-v3]');
    },
    TIMEOUT,
  );

  it(
    'VC-2017: single-play-v1 baseline prints differences and the regime lines but no gate line',
    async () => {
      const r = await run([
        ...base,
        '--games',
        '2',
        '--baseline',
        'single-play-v1',
        '--candidate',
        'split-play-v1',
      ]);
      expect(r.code).toBe(0);
      expect(r.out).not.toContain('gate:');
      expect(r.out).toMatch(/^tree-bid-v3\+single-play-v1 /m);
      expect(r.out.split('\n').filter((l) => REGIME.test(l))).toHaveLength(2);
      expect(r.out.endsWith('\n\n')).toBe(true);
      // A 26-character name keeps the columns aligned with the header.
      const rows = r.out.split('\n');
      expect(rows[2].search(/\d+\.\d %/)).toBe(rows[1].indexOf('made-bid'));
    },
    TIMEOUT,
  );

  it(
    'split-play-v1 against itself gives zero regime differences',
    async () => {
      const r = await run([
        ...base,
        '--games',
        '2',
        '--baseline',
        'split-play-v1',
        '--candidate',
        'split-play-v1',
      ]);
      expect(r.out).toContain('trump hands: points/seat/hand diff (95% CI) +0.00 [+0.00, +0.00]');
      expect(r.out).toContain(
        'no-trump hands: points/seat/hand diff (95% CI) +0.00 [+0.00, +0.00]',
      );
    },
    TIMEOUT,
  );

  it('FR-2041 verdict: met, not met with failing counts, tag, partial run', () => {
    const met = [3, 4, 5, 6].map((n) => cell(n, 0.02, 0.5));
    expect(verdict(met, 'tree-bid-v3', split)).toEqual(['gate: met (FR-2041) [bid: tree-bid-v3]']);
    const bad = [cell(3, 0.02, 0), cell(4, -0.001, 0.5), cell(5, 0.01, 0.5), cell(6, 0.02, 0.5)];
    expect(verdict(bad, 'tree-bid-v3', split)).toEqual([
      'gate: not met (FR-2041; failing: 3p, 4p) [bid: tree-bid-v3]',
    ]);
    expect(verdict([cell(3, 0.02, 0.5)], 'tree-bid-v3', split)).toEqual([
      'gate: not evaluated (partial run) [bid: tree-bid-v3]',
    ]);
  });

  it('VC-2016 synthetic: candidate equal to baseline (identical per-game results) is not met', () => {
    const rate = [0.4, 0.5, 0.6];
    const pts = [100, 120, 90];
    const same = (n: number): Cell =>
      ({
        preset: 'argentina-fidepo',
        players: n,
        games: 3,
        madeDiff: pairedDifference(rate, rate),
        pointsDiff: pairedDifference(pts, pts),
      }) as Cell;
    expect(
      verdict([3, 4, 5, 6].map(same), 'tree-bid-v3', {
        baseline: 'plan-play-v1',
        candidate: 'plan-play-v1',
      }),
    ).toEqual(['gate: not met (FR-1906; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]']);
    expect(
      verdict([3, 4, 5, 6].map(same), 'tree-bid-v3', {
        baseline: 'split-play-v1',
        candidate: 'split-play-v1',
      }),
    ).toEqual(['gate: not met (FR-2041; failing: 3p, 4p, 5p, 6p) [bid: tree-bid-v3]']);
  });

  it('single-play-v1 in the pair, or an ablation, never prints a gate line from verdict()', () => {
    const met = [3, 4, 5, 6].map((n) => cell(n, 0.02, 0.5));
    expect(
      verdict(met, 'tree-bid-v3', { baseline: 'single-play-v1', candidate: 'split-play-v1' }),
    ).toEqual([]);
    expect(
      verdict(met, 'tree-bid-v3', { baseline: 'plan-play-v1', candidate: 'single-play-v1' }),
    ).toEqual([]);
  });

  it('parseSixPlayerP95 reads the candidate row of the 6-player argentina-fidepo block', () => {
    const head =
      'composite                 made-bid   pts/seat/game   made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95';
    const text = [
      'preset: argentina-fidepo  players: 5  games: 1000  baseline: tree-bid-v3+plan-play-v1',
      head,
      'tree-bid-v3+plan-play-v1  50.0 %     1.0             —                         —                         0.50 / 9.99',
      'tree-bid-v3+split-play-v1 50.0 %     1.0             +0.0 pp [+0.0, +0.0]      +0.0 [+0.0, +0.0]         0.10 / 8.88',
      'trump hands: points/seat/hand diff (95% CI) +0.00 [+0.00, +0.00]',
      'no-trump hands: points/seat/hand diff (95% CI) +0.00 [+0.00, +0.00]',
      '',
      'preset: argentina-fidepo  players: 6  games: 1000  baseline: tree-bid-v3+plan-play-v1',
      head,
      'tree-bid-v3+plan-play-v1  50.0 %     1.0             —                         —                         0.60 / 7.77',
      'tree-bid-v3+split-play-v1 50.0 %     1.0             +0.0 pp [+0.0, +0.0]      +0.0 [+0.0, +0.0]         0.12 / 1.85',
      'trump hands: points/seat/hand diff (95% CI) +0.00 [+0.00, +0.00]',
      'no-trump hands: points/seat/hand diff (95% CI) +0.00 [+0.00, +0.00]',
      '',
      'gate: met (FR-2041) [bid: tree-bid-v3]',
      '',
    ].join('\n');
    expect(parseSixPlayerP95(text)).toBe(1.85);
    expect(parseSixPlayerP95(text.split('preset: argentina-fidepo  players: 6')[0])).toBeNull();
  });
});

// Spec 22 head-to-head mode and workers (FR-2210..2213).
const H2H = ['--mode', 'head-to-head', '--preset', 'argentina-fidepo'];
const H2H_HEADER =
  'composite                         made-bid   pts/game        made-bid diff (95% CI)    points diff (95% CI)      decision ms p50/p95';

describe('VC-2210 candidate equal to baseline', () => {
  it(
    'every paired difference is exactly 0 and seat i mod N is the one reported',
    async () => {
      const games = 4;
      const r = await run([
        ...H2H,
        '--players',
        '3',
        '--games',
        String(games),
        '--seed-prefix',
        's',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'plan-play-v1',
      ]);
      expect(r.code).toBe(0);
      const lines = r.out.trimEnd().split('\n');
      expect(lines[3]).toMatch(/\+0\.0 pp \[\+0\.0, \+0\.0\]\s+\+0\.0 \[\+0\.0, \+0\.0\]\s+\d/);

      // Seat i mod 3 of game i, computed directly from the same seeded games.
      const seats = [0, 1, 2].map((i) => ({
        seat: i,
        playerId: `ai-${i}`,
        name: `AI ${i}`,
        kind: 'ai' as const,
      }));
      const bots = createPlayers(
        seats.map((s) => ({ ...s, strategy: 'tree-bid-v1+plan-play-v1' })),
      );
      const made: number[] = [];
      const points: number[] = [];
      for (let i = 0; i < games; i += 1) {
        const rules = getPreset('argentina-fidepo');
        const start = createGame({ gameId: 'eval', rules, seats, seed: `s-${i}` });
        const board = evaluate(runAiLoop(start.state, bots).state);
        made.push(board.madeCount[i % 3] / board.hands.length);
        points.push(board.totals[i % 3]);
      }
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
      const [, rate, pts] = /\s(\d+\.\d) %\s+(-?\d+\.\d)\s/.exec(lines[2]) ?? [];
      expect(rate).toBe((avg(made) * 100).toFixed(1));
      expect(pts).toBe(avg(points).toFixed(1));
    },
    TIMEOUT,
  );
});

describe('VC-2211 head-to-head report', () => {
  it(
    'a 20-game run prints every column for each requested count',
    async () => {
      for (const players of ['3', '4']) {
        const r = await run([
          ...H2H,
          '--players',
          players,
          '--games',
          '20',
          '--bid',
          'tree-bid-v3',
          '--baseline',
          'to-bid-v1',
          '--candidate',
          'plan-play-v1',
        ]);
        expect(r.code).toBe(0);
        const lines = r.out.trimEnd().split('\n');
        expect(lines).toHaveLength(4);
        expect(lines[0]).toBe(
          `preset: argentina-fidepo  players: ${players}  games: 20  mode: head-to-head  baseline: tree-bid-v3+to-bid-v1`,
        );
        expect(lines[1].replace(/ +/g, ' ')).toBe(H2H_HEADER.replace(/ +/g, ' '));
        expect(lines[2]).toMatch(
          /^tree-bid-v3\+to-bid-v1 +\d+\.\d %\s+-?\d+\.\d\s+—\s+—\s+\d+\.\d\d \/ \d+\.\d\d$/,
        );
        expect(lines[3]).toMatch(
          /^tree-bid-v3\+plan-play-v1 +\d+\.\d %\s+-?\d+\.\d\s+[+-]\d+\.\d pp \[[+-]\d+\.\d, [+-]\d+\.\d\]\s+[+-]\d+\.\d \[[+-]\d+\.\d, [+-]\d+\.\d\]\s+\d+\.\d\d \/ \d+\.\d\d$/,
        );
        expect(r.out).not.toContain('gate:');
      }
    },
    TIMEOUT,
  );

  it(
    'the gate bid and pair on a short run print the partial-run gate line',
    async () => {
      const r = await run([
        ...H2H,
        '--players',
        '3',
        '--games',
        '1',
        '--bid',
        'tree-bid-v5-hybrid',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'plan-play-v3',
      ]);
      expect(r.code).toBe(0);
      expect(r.out.trimEnd().split('\n').at(-1)).toBe(
        'gate: not evaluated (partial run) [bid: tree-bid-v5-hybrid]',
      );
    },
    TIMEOUT,
  );
});

describe('VC-2212 workers', () => {
  it.each([
    ['head-to-head', [...H2H, '--players', '3', '--games', '6', '--candidate', 'plan-play-v1']],
    [
      'whole-table, with ESS',
      [
        '--players',
        '3',
        '--games',
        '5',
        '--baseline',
        'plan-play-v1',
        '--candidate',
        'plan-play-v2',
      ],
    ],
  ])(
    '%s: --workers 1 and --workers 4 differ only in decision times',
    async (_, args) => {
      const one = await run([...args, '--workers', '1']);
      const four = await run([...args, '--workers', '4']);
      expect(one.code).toBe(0);
      expect(four.err).toBe('');
      expect(four.code).toBe(0);
      expect(mask(four.out)).toBe(mask(one.out));
    },
    TIMEOUT,
  );

  it.each([
    [['--workers', '0']],
    [['--workers', '1.5']],
    [['--mode', 'foo']],
    [['--mode', 'head-to-head']],
    [['--mode', 'head-to-head', '--preset', 'spain-ludoteka']],
    [[...H2H, '--candidate', 'plan-play-v2', '--ablate', 'rules']],
  ])('%j prints one stderr line, exit 1, nothing on stdout', async (args) => {
    const r = await run(args);
    expect(r.code).toBe(1);
    expect(r.out).toBe('');
    expect(r.err.trimEnd().split('\n')).toHaveLength(1);
    expect(r.err).toMatch(/^eval-plays: /);
  });

  it.each([
    ['throws', "throw new Error('boom\\nsecond line')", 'eval-plays: boom\n'],
    ['exits early', 'process.exit(3)', 'eval-plays: worker exited unexpectedly (code 3)\n'],
    [
      'replies with an error',
      "parentPort.postMessage({ kind: 'error', message: 'bad game' })",
      'eval-plays: bad game\n',
    ],
  ])(
    'a worker that %s gives one stderr line, exit 1 and no gate line',
    async (_, body, message) => {
      const dir = mkdtempSync(path.join(tmpdir(), 'eval-plays-'));
      const entry = path.join(dir, 'worker.mjs');
      writeFileSync(
        entry,
        `import { parentPort } from 'node:worker_threads';\nparentPort.on('message', () => { ${body}; });\n`,
      );
      try {
        for (const mode of [H2H, []]) {
          const r = await run(
            [
              ...mode,
              '--players',
              '3',
              '--games',
              '2',
              '--workers',
              '2',
              '--bid',
              'tree-bid-v5-hybrid',
              '--baseline',
              'plan-play-v1',
              '--candidate',
              'plan-play-v3',
            ],
            { workerEntry: pathToFileURL(entry) },
          );
          expect(r).toEqual({ code: 1, out: '', err: message });
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    },
    TIMEOUT,
  );
});

describe('VC-2213 head-to-head gate line', () => {
  const iv = (mean: number, low: number) => ({ mean, low, high: mean + (mean - low) });
  const cell = (players: number, made = 0.01, low = 0.5, games = 1000) => ({
    players,
    games,
    madeDiff: iv(made, made - 0.01),
    pointsDiff: iv(1, low),
  });
  const gate = { baseline: 'plan-play-v1', candidate: 'plan-play-v3' };
  const bid = 'tree-bid-v5-hybrid';
  const all = [3, 4, 5, 6].map((n) => cell(n));
  const tag = '[bid: tree-bid-v5-hybrid]';

  it('is met when every count passes, with a made-bid difference of 0 allowed', () => {
    expect(headToHeadVerdict(all, bid, gate)).toEqual([`gate: met (FR-2213) ${tag}`]);
    expect(
      headToHeadVerdict(
        [3, 4, 5, 6].map((n) => cell(n, 0)),
        bid,
        gate,
      ),
    ).toEqual([`gate: met (FR-2213) ${tag}`]);
  });

  it('names the failing counts: lower end 0, or a negative made-bid difference', () => {
    expect(headToHeadVerdict([cell(3), cell(4, 0.01, 0), cell(5), cell(6)], bid, gate)).toEqual([
      `gate: not met (FR-2213; failing: 4p) ${tag}`,
    ]);
    expect(
      headToHeadVerdict([cell(3, -0.001), cell(4), cell(5), cell(6, -0.001)], bid, gate),
    ).toEqual([`gate: not met (FR-2213; failing: 3p, 6p) ${tag}`]);
  });

  it('is not evaluated with 3 counts or 999 games', () => {
    const partial = [`gate: not evaluated (partial run) ${tag}`];
    expect(headToHeadVerdict(all.slice(0, 3), bid, gate)).toEqual(partial);
    expect(headToHeadVerdict([...all.slice(0, 3), cell(6, 0.01, 0.5, 999)], bid, gate)).toEqual(
      partial,
    );
  });

  it('prints no line for another bid or policy pair', () => {
    expect(headToHeadVerdict(all, 'tree-bid-v3', gate)).toEqual([]);
    expect(headToHeadVerdict(all, bid, { ...gate, baseline: 'to-bid-v1' })).toEqual([]);
    expect(headToHeadVerdict(all, bid, { ...gate, candidate: 'plan-play-v2' })).toEqual([]);
  });
});
