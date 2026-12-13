// Spec 15 generator extension: `--record bids`, the `play_mode` column, the `record` manifest
// parameter and the 2/3 versions (VC-1510..1516, FR-1515). Every test runs the CLI with `--out`.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { playMode } from '../../../src/players/strategies/baseline';
import { ManifestSchema, type Manifest } from '../../../scripts/datagen/schema';
import { makeTempDir, runCli } from './helpers';

const T = 120_000;
const FIVE = Array(5).fill('baseline-v1').join(',');

function readManifest(out: string, id: string): Manifest {
  return ManifestSchema.parse(
    JSON.parse(readFileSync(path.join(out, id, 'manifest.json'), 'utf8')),
  );
}

function rows(out: string, id: string, table: 'games' | 'hands' | 'decisions') {
  const out2: Record<string, unknown>[] = [];
  for (const entry of readManifest(out, id).shards) {
    if (entry.status !== 'complete') continue;
    const text = gunzipSync(readFileSync(path.join(out, id, entry.files[table].path))).toString();
    for (const line of text.split('\n')) if (line !== '') out2.push(JSON.parse(line));
  }
  return out2;
}

function shardHashes(out: string, id: string): string[] {
  return readManifest(out, id).shards.flatMap((s) =>
    s.status === 'complete' ? Object.values(s.files).map((f) => f.sha256) : [],
  );
}

function run(out: string, id: string, extra: string[], players = 5, games = 10) {
  return runCli([
    ...['run', '--run-id', id, '--preset', 'argentina-fidepo', '--players', String(players)],
    ...['--games', String(games), '--shard-size', '5', '--workers', '1', '--out', out],
    ...extra,
  ]);
}

describe('--record bids (FR-1510, FR-1511, FR-1512, FR-1515)', () => {
  it(
    'VC-1510/1512/1516 + FR-1515: 1,050 bid rows, no hidden_ column, validate OK, deterministic',
    async () => {
      const a = makeTempDir();
      const b = makeTempDir();
      const args = ['--record', 'bids', '--strategies', FIVE, '--replay-every', '1'];
      expect((await run(a, 'b', args)).code).toBe(0);
      expect((await run(b, 'b', args)).code).toBe(0);
      const decisions = rows(a, 'b', 'decisions');
      expect(decisions).toHaveLength(5 * 21 * 10);
      for (const row of decisions) {
        expect(row.decision_type).toBe('bid');
        expect(Object.keys(row).filter((k) => k.startsWith('hidden_'))).toEqual([]);
        expect(row.play_mode).toBe(
          playMode(row.game_id as string, row.hand_index as number, row.seat as number),
        );
        expect(row.strategy).toBe('baseline-v1');
      }
      expect(rows(a, 'b', 'hands')).toHaveLength(10 * 21);
      const manifest = readManifest(a, 'b');
      expect(manifest.params.record).toBe('bids');
      expect(manifest.params.strategies).toEqual(Array(5).fill('baseline-v1'));
      expect(manifest.schema_version).toBe(2);
      expect(manifest.generator_version).toBe(4);
      const v = await runCli(['validate', '--run-id', 'b', '--out', a]);
      expect(v.code).toBe(0);
      expect(v.stdout.split('\n').slice(0, 2)).toEqual(['validate: b  status: OK', 'record: bids']);
      expect(shardHashes(a, 'b')).toEqual(shardHashes(b, 'b'));
      expect(shardHashes(a, 'b').length).toBeGreaterThan(0);
    },
    T,
  );

  it(
    'VC-1511: --record all has play_mode (baseline-v1, baseline-v1-tobid) and null for random',
    async () => {
      const out = makeTempDir();
      const strategies = ['baseline-v1', 'baseline-v1-tobid', 'random'];
      expect((await run(out, 'all', ['--strategies', strategies.join(',')], 3, 4)).code).toBe(0);
      expect(readManifest(out, 'all').params.record).toBe('all');
      const decisions = rows(out, 'all', 'decisions');
      expect(decisions.some((r) => r.decision_type === 'play')).toBe(true);
      expect(decisions.some((r) => 'hidden_hands' in r)).toBe(true);
      for (const row of decisions) {
        const expected =
          row.seat === 0
            ? playMode(row.game_id as string, row.hand_index as number, 0)
            : row.seat === 1
              ? 'to-bid'
              : null;
        expect(row.play_mode).toBe(expected);
      }
      const v = await runCli(['validate', '--run-id', 'all', '--out', out]);
      expect(v.code).toBe(0);
      expect(v.stdout.split('\n')[1]).toBe('record: all');
    },
    T,
  );

  it(
    'VC-1512: a hand-edited hand_tricks_won fails validate and names check 6',
    async () => {
      const out = makeTempDir();
      expect((await run(out, 'e', ['--record', 'bids', '--strategies', FIVE], 5, 5)).code).toBe(0);
      const manifest = readManifest(out, 'e');
      const entry = manifest.shards[0];
      if (entry.status !== 'complete') throw new Error('shard not complete');
      const file = path.join(out, 'e', entry.files.decisions.path);
      const lines = gunzipSync(readFileSync(file)).toString().split('\n').filter(Boolean);
      const row = JSON.parse(lines[0]) as { hand_tricks_won: number };
      row.hand_tricks_won += 1;
      lines[0] = JSON.stringify(row);
      const bytes = gzipSync(lines.map((l) => `${l}\n`).join(''));
      writeFileSync(file, bytes);
      entry.files.decisions = {
        ...entry.files.decisions,
        bytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      };
      writeFileSync(path.join(out, 'e', 'manifest.json'), JSON.stringify(manifest, null, 2));
      const v = await runCli(['validate', '--run-id', 'e', '--out', out]);
      expect(v.code).toBe(1);
      expect(v.stderr).toMatch(/^generate-data: validate: check 6 \(labels\): /);
    },
    T,
  );
});

describe('usage, resume guard and versions (FR-1513, FR-1514, §7.3)', () => {
  it(
    'VC-1515: --record maybe prints the usage error and writes nothing',
    async () => {
      const out = makeTempDir();
      const r = await run(out, 'm', ['--record', 'maybe']);
      expect(r.code).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toBe('generate-data: --record must be all, bids or plays\n');
      expect((await runCli(['validate', '--run-id', 'm', '--out', out])).code).toBe(1);
    },
    T,
  );

  it(
    'VC-1513: resuming with a different --record is refused and changes nothing',
    async () => {
      const out = makeTempDir();
      expect((await run(out, 'r', ['--record', 'bids'], 3, 2)).code).toBe(0);
      const before = shardHashes(out, 'r');
      const manifestText = readFileSync(path.join(out, 'r', 'manifest.json'), 'utf8');
      const r = await run(out, 'r', ['--record', 'all'], 3, 2);
      expect(r.code).toBe(1);
      expect(r.stderr).toBe('generate-data: run "r" has a different record\n');
      expect(readFileSync(path.join(out, 'r', 'manifest.json'), 'utf8')).toBe(manifestText);
      expect(shardHashes(out, 'r')).toEqual(before);
    },
    T,
  );

  it(
    'VC-1514: a manifest edited to generator_version 2 (or schema 1) is refused by run and validate',
    async () => {
      const out = makeTempDir();
      expect((await run(out, 'o', ['--record', 'bids'], 3, 2)).code).toBe(0);
      const file = path.join(out, 'o', 'manifest.json');
      for (const [schema, generator] of [
        [2, 3],
        [1, 4],
      ]) {
        const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
        manifest.schema_version = schema;
        manifest.generator_version = generator;
        writeFileSync(file, JSON.stringify(manifest, null, 2));
        const text = readFileSync(file, 'utf8');
        const message = `generate-data: run "o" was written by schema ${schema}/generator ${generator}; this build needs 2/4\n`;
        const v = await runCli(['validate', '--run-id', 'o', '--out', out]);
        expect([v.code, v.stdout, v.stderr]).toEqual([1, '', message]);
        const r = await run(out, 'o', ['--record', 'bids'], 3, 2);
        expect([r.code, r.stdout, r.stderr]).toEqual([1, '', message]);
        expect(readFileSync(file, 'utf8')).toBe(text);
      }
    },
    T,
  );
});
