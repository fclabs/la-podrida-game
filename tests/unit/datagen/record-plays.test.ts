// Spec 20 generator extension: `--record plays` (FR-2002, VC-2002, VC-2024 first half). Every test
// runs the CLI with `--out`.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { RECORD_MODES } from '../../../scripts/datagen/constants';
import {
  DecisionRowSchema,
  ManifestSchema,
  PlayDecisionRowSchema,
  type Manifest,
} from '../../../scripts/datagen/schema';
import { makeTempDir, runCli } from './helpers';

const T = 120_000;
const THREE = 'random,random,random';

function readManifest(out: string, id: string): Manifest {
  return ManifestSchema.parse(
    JSON.parse(readFileSync(path.join(out, id, 'manifest.json'), 'utf8')),
  );
}

function decisions(out: string, id: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  for (const entry of readManifest(out, id).shards) {
    if (entry.status !== 'complete') continue;
    const text = gunzipSync(
      readFileSync(path.join(out, id, entry.files.decisions.path)),
    ).toString();
    for (const line of text.split('\n')) if (line !== '') rows.push(JSON.parse(line));
  }
  return rows;
}

function run(out: string, id: string, extra: string[], games = 2) {
  return runCli([
    ...['run', '--run-id', id, '--preset', 'argentina-fidepo', '--players', '3'],
    ...['--games', String(games), '--shard-size', '2', '--workers', '1', '--out', out],
    ...extra,
  ]);
}

describe('PlayDecisionRowSchema and RECORD_MODES (spec 20 FR-2002, VC-2024)', () => {
  it('RECORD_MODES is all, bids, plays', () => {
    expect([...RECORD_MODES]).toEqual(['all', 'bids', 'plays']);
  });

  it('has every DecisionRowSchema column except hidden_hands and hidden_stock_left', () => {
    const all = Object.keys(DecisionRowSchema.shape);
    const plays = Object.keys(PlayDecisionRowSchema.shape);
    expect(plays).toEqual(all.filter((k) => k !== 'hidden_hands' && k !== 'hidden_stock_left'));
    expect(plays.filter((k) => k.startsWith('hidden_'))).toEqual([]);
  });

  it('accepts a play row and rejects a bid row or a hidden_* key', () => {
    const base = Object.fromEntries(Object.keys(PlayDecisionRowSchema.shape).map((k) => [k, null]));
    expect(PlayDecisionRowSchema.shape.decision_type.safeParse('bid').success).toBe(false);
    expect(PlayDecisionRowSchema.shape.decision_type.safeParse('play').success).toBe(true);
    expect(PlayDecisionRowSchema.safeParse({ ...base, hidden_hands: [] }).success).toBe(false);
  });
});

describe('--record plays (FR-2002)', () => {
  it(
    'VC-2002: only play rows, no hidden_* key, labels filled, validate prints record: plays',
    async () => {
      const out = makeTempDir();
      const args = ['--record', 'plays', '--strategies', THREE, '--replay-every', '1'];
      const r = await run(out, 'p', args);
      expect([r.code, r.stderr]).toEqual([0, '']);
      const rows = decisions(out, 'p');
      // 3 players, 2 games: one play per seat per card dealt, no bid rows.
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) {
        expect(PlayDecisionRowSchema.safeParse(row).success).toBe(true);
        expect(row.decision_type).toBe('play');
        expect(Object.keys(row).filter((k) => k.startsWith('hidden_'))).toEqual([]);
        for (const k of ['hand_bid', 'hand_tricks_won', 'hand_made', 'hand_points']) {
          expect(row[k]).not.toBeNull();
        }
        expect(typeof row.won_this_trick).toBe('boolean');
      }
      const manifest = readManifest(out, 'p');
      expect(manifest.params.record).toBe('plays');
      expect(manifest.generator_version).toBe(4);
      const v = await runCli(['validate', '--run-id', 'p', '--out', out]);
      expect(v.code).toBe(0);
      expect(v.stdout.split('\n').slice(0, 2)).toEqual([
        'validate: p  status: OK',
        'record: plays',
      ]);
      expect(v.stdout).toMatch(/made-bid rate: \d+\.\d%/);
    },
    T,
  );

  it(
    'VC-2002: --record nope prints the usage error and writes nothing',
    async () => {
      const out = makeTempDir();
      const r = await run(out, 'n', ['--record', 'nope', '--strategies', THREE]);
      expect(r.code).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toBe('generate-data: --record must be all, bids or plays\n');
      expect((await runCli(['validate', '--run-id', 'n', '--out', out])).code).toBe(1);
    },
    T,
  );

  it(
    'VC-2002: resuming a plays run with --record all (or bids) is refused',
    async () => {
      const out = makeTempDir();
      expect((await run(out, 'r', ['--record', 'plays', '--strategies', THREE])).code).toBe(0);
      const text = readFileSync(path.join(out, 'r', 'manifest.json'), 'utf8');
      for (const mode of ['all', 'bids']) {
        const r = await run(out, 'r', ['--record', mode, '--strategies', THREE]);
        expect(r.code).toBe(1);
        expect(r.stderr).toBe('generate-data: run "r" has a different record\n');
      }
      expect(readFileSync(path.join(out, 'r', 'manifest.json'), 'utf8')).toBe(text);
    },
    T,
  );
});
