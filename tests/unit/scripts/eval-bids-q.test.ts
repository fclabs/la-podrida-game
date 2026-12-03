// eval-bids-q pair mode (spec 18 FR-1808, FR-1811; VC-1814, 1815, 1818, 1823 first half).
import { describe, expect, it } from 'vitest';
import { runCli } from '@/scripts/eval-bids-q';
import type { AIStrategy } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';

function run(args: string[], resolve?: (name: string) => AIStrategy) {
  let out = '';
  let err = '';
  const code = runCli(args, { stdout: (t) => (out += t), stderr: (t) => (err += t) }, resolve);
  return { code, out, err };
}

const TIMEOUT = 120_000;

// Captured from the code BEFORE the refactor: `--model bid-q-v3.json --players 3 --games 4 --seed-prefix reg`.
const LEGACY_OUTPUT = `eval-bids-q: players 3  games 4  seed-prefix reg
baseline-v1-tobid:  made-bid 31.9%  points/seat/game 219.3
tree-bid-v1:        made-bid 41.7%  points/seat/game 253.5
tree-bid-v2:        made-bid 44.3%  points/seat/game 262.7
mixed table v2 − v1: points/seat/game +21.1 [-1.6, +43.8]  made-bid +6.8 pp [-3.0, +16.6]

`;

describe('VC-1823 legacy --model mode', () => {
  it(
    'prints the output captured before the refactor',
    () => {
      const r = run([
        '--model',
        'src/players/models/bid-q-v3.json',
        '--players',
        '3',
        '--games',
        '4',
        '--seed-prefix',
        'reg',
      ]);
      expect(r.code).toBe(0);
      expect(r.out).toBe(LEGACY_OUTPUT);
    },
    TIMEOUT,
  );

  it('an unknown strategy name exits 1 with the message and plays nothing', () => {
    const r = run(['--baseline', 'nope', '--candidate', 'tree-bid-v3']);
    expect(r).toEqual({ code: 1, out: '', err: 'eval-bids-q: unknown strategy nope\n' });
    const c = run(['--baseline', 'tree-bid-v3', '--candidate', 'tree-bid-v3+nope']);
    expect(c).toEqual({
      code: 1,
      out: '',
      err: 'eval-bids-q: unknown strategy tree-bid-v3+nope\n',
    });
  });

  it('needs both --baseline and --candidate', () => {
    expect(run(['--baseline', 'tree-bid-v3']).code).toBe(1);
  });
});

describe('VC-1814 / VC-1815 pair mode', () => {
  const args = [
    '--baseline',
    'tree-bid-v3',
    '--candidate',
    'tree-bid-v3',
    '--games',
    '2',
    '--seed-prefix',
    'a',
  ];

  it(
    'identical strategies: all four counts, interval contains 0, gate not met; deterministic',
    () => {
      const a = run(args);
      expect(a.code).toBe(0);
      for (const n of [3, 4, 5, 6]) expect(a.out).toContain(`players ${n}  games 2`);
      expect(a.out.match(/made-bid candidate [\d.]+% {2}baseline [\d.]+%/g)).toHaveLength(4);
      const points = [
        ...a.out.matchAll(/points\/seat\/game candidate − baseline \S+ \[(\S+), (\S+)\]/g),
      ];
      expect(points).toHaveLength(4);
      for (const m of points) expect(Number(m[1]) <= 0 && Number(m[2]) >= 0).toBe(true);
      expect(a.out).toMatch(/\ngate: not met \(failing: [3-6]p(, [3-6]p)*\)\n$/);
      expect(run(args).out).toBe(a.out);
    },
    TIMEOUT,
  );

  it(
    '--players 4 only is a partial run',
    () => {
      const r = run([...args, '--players', '4']);
      expect(r.out).toContain('players 4  games 2');
      expect(r.out).not.toContain('players 3');
      expect(r.out.endsWith('gate: not evaluated (partial run)\n')).toBe(true);
    },
    TIMEOUT,
  );
});

describe('VC-1818 play-policy mismatch', () => {
  const base = getStrategy('tree-bid-v3+plan-play-v1');
  const stub: AIStrategy = {
    name: 'stub',
    playPolicy: 'plan-play-v2',
    choose: (v, m, r, k) => getStrategy('tree-bid-v3').choose(v, m, r, k),
  };
  const composite: AIStrategy = { name: 'stub+plan-play-v1', choose: base.choose };
  const resolve = (name: string): AIStrategy =>
    name === 'stub' ? stub : name === 'stub+plan-play-v1' ? composite : getStrategy(name);

  it(
    'prints the mismatch line and a not-met gate (mismatch wins over a partial run)',
    () => {
      const r = run(
        [
          '--baseline',
          'tree-bid-v3+plan-play-v1',
          '--candidate',
          'stub+plan-play-v1',
          '--games',
          '2',
          '--players',
          '3',
        ],
        resolve,
      );
      expect(r.out).toContain('play-policy mismatch: model plan-play-v2, composite plan-play-v1\n');
      expect(r.out.endsWith('gate: not met (play-policy mismatch)\n')).toBe(true);
    },
    TIMEOUT,
  );

  it(
    'a matching play policy has no mismatch line',
    () => {
      const r = run(
        [
          '--baseline',
          'tree-bid-v3+plan-play-v1',
          '--candidate',
          'stub+plan-play-v1',
          '--games',
          '2',
          '--players',
          '3',
        ],
        (n) => (n === 'stub' ? { ...stub, playPolicy: 'plan-play-v1' } : resolve(n)),
      );
      expect(r.out).not.toContain('mismatch');
      expect(r.out.endsWith('gate: not evaluated (partial run)\n')).toBe(true);
    },
    TIMEOUT,
  );
});
