// bench-moves (spec 11 FR-1113..FR-1117; VC-1113, VC-1115..VC-1117). Every test drives the
// real route handlers over a MemoryObjectStore through the in-process fetch; no network.
import { describe, expect, it } from 'vitest';
import { runBench, runCli, type BenchDeps } from '@/scripts/bench-moves';
import { inProcessApi } from './helpers/in-process-fetch';

const URL_ = 'https://bench.example.test';

/** A clock where every call advances by `step` ms: a timed request then lasts exactly `step`. */
function steppingClock(step: number): () => number {
  let t = 0;
  return () => {
    t += step;
    return t;
  };
}

function deps(over: Partial<BenchDeps> & Pick<BenchDeps, 'fetch'>): BenchDeps {
  return { now: steppingClock(7), ...over };
}

const warm = (samples: number) => ({
  baseUrl: URL_,
  scenario: 'warm' as const,
  samples,
  limitMs: 500,
});

interface Harness {
  stdout: string[];
  stderr: string[];
  io: { stdout(l: string): void; stderr(l: string): void };
}
function harness(): Harness {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    io: { stdout: (l) => void stdout.push(l), stderr: (l) => void stderr.push(l) },
  };
}

describe('VC-1113 warm', () => {
  it('100 samples against the real handlers: n 100, integer p95, passed = p95 < 500', async () => {
    const api = inProcessApi();
    const { line, error } = await runBench(deps({ fetch: api.fetch }), warm(100));
    expect(error).toBeUndefined();
    expect(line.n).toBe(100);
    expect(Number.isInteger(line.p95Ms)).toBe(true);
    expect(line.passed).toBe(line.p95Ms < 500);
    expect(Object.keys(line)).toEqual([
      'check',
      'scenario',
      'baseUrl',
      'startedAt',
      'n',
      'minMs',
      'p50Ms',
      'p95Ms',
      'maxMs',
      'baselineMedianMs',
      'limitMs',
      'passed',
    ]);
    expect(line).toMatchObject({
      check: 'bench-moves',
      scenario: 'warm',
      baseUrl: URL_,
      limitMs: 500,
    });
    // 3 untimed warm-up moves precede the timed ones.
    const moves = api.requests.filter((r) => r.path.endsWith('/moves'));
    expect(moves.length).toBeGreaterThanOrEqual(103);
  });

  it('a clock that makes every request 600 ms gives passed false and exit 1', async () => {
    const api = inProcessApi();
    const { line } = await runBench(deps({ fetch: api.fetch, now: steppingClock(600) }), warm(10));
    expect(line).toMatchObject({
      n: 10,
      minMs: 600,
      p50Ms: 600,
      p95Ms: 600,
      maxMs: 600,
      passed: false,
    });
    const h = harness();
    const code = await runCli(['--base-url', URL_, '--scenario', 'warm', '--samples', '10'], {
      env: {},
      io: h.io,
      fetch: api.fetch,
      now: steppingClock(600),
    });
    expect(code).toBe(1);
    expect(JSON.parse(h.stdout[0]).passed).toBe(false);
  });

  it('percentiles are nearest rank on the sorted samples', async () => {
    const api = inProcessApi();
    // Timed requests last 10, 20, ..., 100 ms in order; all other requests last 1 ms.
    let t = 0;
    const timedDurations = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
    let timed = 0;
    const now = (): number => t;
    const fetchWrapped: typeof fetch = async (input, init) => {
      const res = await api.fetch(input, init);
      const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
      if (path.endsWith('/moves')) {
        // The first 3 moves are untimed warm-up; their durations are discarded by the script.
        t += timed < 3 ? 1 : timedDurations[timed - 3];
        timed += 1;
      } else t += 1;
      return res;
    };
    const { line } = await runBench(deps({ fetch: fetchWrapped, now }), warm(10));
    expect(line).toMatchObject({
      n: 10,
      minMs: 10,
      p50Ms: 50,
      p95Ms: 100,
      maxMs: 100,
      passed: true,
    });
    expect(line.baselineMedianMs).toBe(1);
  });

  it('plays on across game over by creating a new game', async () => {
    const api = inProcessApi();
    const { line } = await runBench(deps({ fetch: api.fetch }), warm(400));
    expect(line.n).toBe(400);
    expect(
      api.requests.filter((r) => r.method === 'POST' && r.path === '/api/games').length,
    ).toBeGreaterThan(1);
  });
});

describe('VC-1115 cold', () => {
  it('times one first move: n 1 and passed true whatever the time', async () => {
    const api = inProcessApi();
    const { line } = await runBench(deps({ fetch: api.fetch, now: steppingClock(9000) }), {
      baseUrl: URL_,
      scenario: 'cold',
      samples: 1,
      limitMs: 500,
    });
    expect(line).toMatchObject({ n: 1, p95Ms: 9000, passed: true });
    expect(api.requests.map((r) => `${r.method} ${r.path}`).slice(0, 2)).toEqual([
      'POST /api/games',
      expect.stringMatching(/^POST \/api\/games\/[a-z2-7]{26}\/moves$/),
    ]);
  });

  it('--scenario cold --samples 2 exits 2 with one stderr line', async () => {
    const h = harness();
    const code = await runCli(['--base-url', URL_, '--scenario', 'cold', '--samples', '2'], {
      env: {},
      io: h.io,
      fetch: inProcessApi().fetch,
      now: steppingClock(1),
    });
    expect(code).toBe(2);
    expect(h.stdout).toEqual([]);
    expect(h.stderr).toHaveLength(1);
  });
});

describe('VC-1116 baseline', () => {
  it('takes 20 presets timings after the samples and reports an integer median', async () => {
    const api = inProcessApi();
    const { line } = await runBench(deps({ fetch: api.fetch }), warm(5));
    expect(Number.isInteger(line.baselineMedianMs)).toBe(true);
    const presets = api.requests.filter((r) => r.path === '/api/presets');
    expect(presets).toHaveLength(20);
    const lastMove = api.requests.map((r) => r.path.endsWith('/moves')).lastIndexOf(true);
    expect(api.requests.findIndex((r) => r.path === '/api/presets')).toBeGreaterThan(lastMove);
  });
});

describe('VC-1117 failure and boundary paths', () => {
  it('a server answering 404 on moves gives exit 1 with passed false', async () => {
    const api = inProcessApi();
    const fetch404: typeof fetch = async (input, init) => {
      const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
      return path.endsWith('/moves') ? new Response('{}', { status: 404 }) : api.fetch(input, init);
    };
    const h = harness();
    const code = await runCli(['--base-url', URL_, '--scenario', 'warm', '--samples', '5'], {
      env: {},
      io: h.io,
      fetch: fetch404,
      now: steppingClock(1),
    });
    expect(code).toBe(1);
    expect(JSON.parse(h.stdout[0])).toMatchObject({ passed: false, baselineMedianMs: null, n: 0 });
  });

  it('a 404 on a timed move after some samples keeps n = samples taken', async () => {
    const api = inProcessApi();
    let moves = 0;
    const flaky: typeof fetch = async (input, init) => {
      const path = new URL(typeof input === 'string' ? input : (input as Request).url).pathname;
      if (path.endsWith('/moves') && (moves += 1) > 6) return new Response('{}', { status: 404 });
      return api.fetch(input, init);
    };
    const { line, error } = await runBench(deps({ fetch: flaky }), warm(10));
    expect(line).toMatchObject({ n: 3, passed: false, baselineMedianMs: null });
    expect(error?.name).toBe('HttpStatusError');
  });

  it('a network error and a timeout end the run with exit 1', async () => {
    const boom: typeof fetch = async () => {
      throw new TypeError('fetch failed');
    };
    expect((await runBench(deps({ fetch: boom }), warm(3))).line.passed).toBe(false);
    const hang: typeof fetch = () => new Promise<Response>(() => undefined);
    const out = await runBench(deps({ fetch: hang, timeoutMs: 20 }), warm(3));
    expect(out.line).toMatchObject({ passed: false, n: 0, baselineMedianMs: null });
    expect(out.error?.name).toBe('RequestTimeoutError');
  });

  it('an aborted signal ends the run with passed false', async () => {
    const c = new AbortController();
    c.abort();
    const out = await runBench(deps({ fetch: inProcessApi().fetch, signal: c.signal }), warm(3));
    expect(out.line.passed).toBe(false);
    expect(out.error?.name).toBe('InterruptedError');
  });

  it.each([
    ['--samples 0', ['--base-url', URL_, '--scenario', 'warm', '--samples', '0'], {}],
    ['missing --scenario', ['--base-url', URL_], {}],
    ['missing --base-url', ['--scenario', 'warm'], {}],
    ['http base url', ['--base-url', 'http://x.test', '--scenario', 'warm'], {}],
    ['bad base url', ['--base-url', 'nope', '--scenario', 'warm'], {}],
    ['unknown scenario', ['--base-url', URL_, '--scenario', 'hot'], {}],
    ['--samples 1001', ['--base-url', URL_, '--scenario', 'warm', '--samples', '1001'], {}],
    ['removed stale scenario', ['--base-url', URL_, '--scenario', 'stale'], {}],
  ])('usage error exits 2 with one stderr line: %s', async (_name, args, env) => {
    const h = harness();
    const code = await runCli(args, {
      env,
      io: h.io,
      fetch: inProcessApi().fetch,
      now: steppingClock(1),
    });
    expect(code).toBe(2);
    expect(h.stdout).toEqual([]);
    expect(h.stderr).toHaveLength(1);
    expect(h.stderr[0]).toMatch(/^bench-moves: /);
  });

  it('--p95-limit-ms is honoured', async () => {
    const h = harness();
    const code = await runCli(
      ['--base-url', URL_, '--scenario', 'warm', '--samples', '4', '--p95-limit-ms', '5'],
      {
        env: {},
        io: h.io,
        fetch: inProcessApi().fetch,
        now: steppingClock(7),
      },
    );
    expect(code).toBe(1);
    expect(JSON.parse(h.stdout[0])).toMatchObject({ limitMs: 5, p95Ms: 7, passed: false });
  });
});
