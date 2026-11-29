// Spec 14 data generator: no-trump hands (FR-1460..1463, VC-1471..1473). Recorder-level tests use
// synthetic rules built from LEGACY_PRESETS; the CLI tests use the shipped default preset.
import { createHash } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { cardId } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { RuleSet } from '@/src/domain/rules';
import { createGame } from '@/src/engine/engine';
import { maxCardsPerPlayer } from '@/src/engine/sequence';
import { createAiPlayer } from '@/src/players/ai-player';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';
import { GENERATOR_VERSION, SCHEMA_VERSION } from '../../../scripts/datagen/constants';
import { buildTables } from '../../../scripts/datagen/labels';
import { createRecorder } from '../../../scripts/datagen/recorder';
import { HandsRowSchema, ManifestSchema, type Manifest } from '../../../scripts/datagen/schema';
import { LEGACY_PRESETS } from '../support/legacy-presets';
import { makeSeats } from '../engine/helpers';
import { makeTempDir, runCli } from './helpers';

const T = 120_000;

/** Legacy `argentina-fidepo` with no-trump max hands, free void play and the 1..max,max,max..1 plan. */
function noTrumpRules(): RuleSet {
  const rules = structuredClone(LEGACY_PRESETS['argentina-fidepo']);
  rules.play.mustTrumpWhenVoid = false;
  rules.trump = { ...rules.trump, noTrumpOnMaxHand: true };
  rules.handSequence = [
    { kind: 'range', from: 1, to: 'max' },
    { kind: 'repeat', cards: 'max', times: 1 },
    { kind: 'range', from: 'max', to: 1 },
  ];
  return rules;
}

function playRecorded(n: number, seed: string) {
  const rules = noTrumpRules();
  const seats = makeSeats(n, Array<'ai'>(n).fill('ai')).map((s) => ({ ...s, strategy: 'random' }));
  const initial = createGame({ gameId: seed, rules, seats, seed }).state;
  const rec = createRecorder(initial);
  const players = seats.map((s) =>
    createAiPlayer(s.seat, s.name, rec.wrapStrategy(s.seat, getStrategy('random'))),
  );
  const result = runAiLoop(initial, players, { onTransition: rec.onTransition, maxMoves: 5000 });
  const tables = buildTables({
    run_id: 'nt',
    shard: 0,
    preset: 'argentina-fidepo',
    strategies: seats.map(() => 'random'),
    initial,
    final: result.state,
    events: result.events,
    pending: rec.rows(),
  });
  return { rules, initial, result, rows: rec.rows(), tables };
}

describe('versions (FR-1462)', () => {
  it('GENERATOR_VERSION is 3 and SCHEMA_VERSION is 2 (spec 15 FR-1514)', () => {
    expect(GENERATOR_VERSION).toBe(3);
    expect(SCHEMA_VERSION).toBe(2);
  });
});

describe('no-trump recording (FR-1460, FR-1463, VC-1473)', () => {
  it.each([3, 4])(
    'N = %i: hands rows and hidden_stock_left on max and other hands',
    (n) => {
      const { rules, rows, tables } = playRecorded(n, `nt-${n}`);
      const max = maxCardsPerPlayer(rules.deck, n);
      const deck = buildDeck(rules.deck, n).map(cardId);

      // FR-1460: hands rows.
      expect(tables.hands.filter((h) => h.cards_dealt === max)).toHaveLength(3);
      for (const hand of tables.hands) {
        expect(HandsRowSchema.parse(hand)).toEqual(hand);
        if (hand.cards_dealt === max) {
          expect(hand.trump_card).toBeNull();
          expect(hand.trump_in_dealer_hand).toBe(false);
        } else {
          expect(typeof hand.trump_card).toBe('string');
        }
      }

      // FR-1463 / VC-1473: decisions rows.
      let maxRows = 0;
      let otherRows = 0;
      for (const row of rows) {
        const dealt = new Set([...row.hidden_hands.flat(), ...row.cards_played_this_hand]);
        if (row.cards_dealt === max) {
          maxRows += 1;
          expect(row.trump_card).toBeNull();
          expect(row.trump_in_dealer_hand).toBe(false);
          // Every deck card in no seat's dealt hand: N = 3 one undealt card, N = 4 none.
          expect(row.hidden_stock_left).toEqual(deck.filter((id) => !dealt.has(id)));
          expect(row.hidden_stock_left).toHaveLength(n === 3 ? 1 : 0);
        } else {
          otherRows += 1;
          expect(row.trump_card).not.toBeNull();
          expect(row.hidden_stock_left).not.toContain(row.trump_card);
          expect(row.hidden_stock_left).toEqual(
            deck.filter((id) => !dealt.has(id) && id !== row.trump_card),
          );
        }
      }
      expect(maxRows).toBeGreaterThan(0);
      expect(otherRows).toBeGreaterThan(0);
    },
    T,
  );
});

type Table = 'games' | 'hands' | 'decisions';

function readRunManifest(out: string, runId: string): Manifest {
  return ManifestSchema.parse(
    JSON.parse(readFileSync(path.join(out, runId, 'manifest.json'), 'utf8')),
  );
}

function readRows(out: string, runId: string, table: Table): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  for (const entry of readRunManifest(out, runId).shards) {
    if (entry.status !== 'complete') continue;
    const text = gunzipSync(
      readFileSync(path.join(out, runId, entry.files[table].path)),
    ).toString();
    for (const line of text.split('\n')) if (line !== '') rows.push(JSON.parse(line));
  }
  return rows;
}

/** Rewrites a shard table through `edit` and updates the manifest bytes, sha256 and rows. */
function rewriteTable(
  out: string,
  runId: string,
  shard: number,
  table: Table,
  edit: (lines: string[]) => string[],
): void {
  const runDir = path.join(out, runId);
  const manifest = readRunManifest(out, runId);
  const entry = manifest.shards[shard];
  if (entry.status !== 'complete') throw new Error('shard is not complete');
  const file = path.join(runDir, entry.files[table].path);
  const lines = gunzipSync(readFileSync(file)).toString().split('\n').filter(Boolean);
  const edited = edit(lines);
  const bytes = gzipSync(edited.map((l) => `${l}\n`).join(''));
  writeFileSync(file, bytes);
  entry.files[table] = {
    path: entry.files[table].path,
    bytes: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    rows: edited.length,
  };
  writeFileSync(path.join(runDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
}

/** Rewrites every `hands` row of shards `shards` through `edit`. */
function rewriteHands(
  out: string,
  runId: string,
  shards: number[],
  edit: (row: Record<string, unknown>) => void,
): void {
  for (const shard of shards) {
    rewriteTable(out, runId, shard, 'hands', (lines) =>
      lines.map((line) => {
        const row = JSON.parse(line) as Record<string, unknown>;
        edit(row);
        return JSON.stringify(row);
      }),
    );
  }
}

describe('default preset through the CLI (FR-1460, VC-1470)', () => {
  it(
    '5 games, 3 players: max-hand rows have a null trump, the rest a card; validate exits 0',
    async () => {
      const out = makeTempDir();
      try {
        const run = await runCli([
          ...['run', '--run-id', 't', '--games', '5', '--shard-size', '5', '--workers', '1'],
          ...['--out', out],
        ]);
        expect(run.code).toBe(0);
        const hands = readRows(out, 't', 'hands');
        const max = maxCardsPerPlayer(LEGACY_PRESETS['argentina-fidepo'].deck, 3);
        expect(max).toBe(17);
        const maxRows = hands.filter((h) => h.cards_dealt === max);
        const otherRows = hands.filter((h) => h.cards_dealt !== max);
        expect(maxRows).toHaveLength(5 * 3);
        expect(otherRows.length).toBe(5 * 32);
        for (const row of maxRows) {
          expect(row.trump_card).toBeNull();
          expect(row.trump_in_dealer_hand).toBe(false);
        }
        for (const row of otherRows) expect(typeof row.trump_card).toBe('string');
        const validate = await runCli(['validate', '--run-id', 't', '--out', out]);
        expect(validate.stderr).toBe('');
        expect(validate.code).toBe(0);
      } finally {
        rmSync(out, { recursive: true, force: true });
      }
    },
    T,
  );
});

describe('validate (FR-1461, VC-1471)', () => {
  it(
    'passes on a dataset of the current generator and on one with every trump null',
    async () => {
      const out = makeTempDir();
      try {
        const run = await runCli([
          ...['run', '--run-id', 'p', '--games', '6', '--shard-size', '3', '--workers', '1'],
          ...['--replay-every', '1', '--out', out],
        ]);
        expect(run.code).toBe(0);

        // The shipped preset records null trumps on max hands and a card elsewhere.
        const hands = readRows(out, 'p', 'hands');
        expect(hands.some((h) => h.trump_card === null)).toBe(true);
        expect(hands.some((h) => h.trump_card !== null)).toBe(true);
        const before = await runCli(['validate', '--run-id', 'p', '--out', out]);
        expect(before.stderr).toBe('');
        expect(before.code).toBe(0);

        // FR-1461: nulling every hands row stays valid (scoring never reads the trump).
        rewriteHands(out, 'p', [0, 1], (row) => {
          row.trump_card = null;
          row.trump_in_dealer_hand = false;
        });
        expect(readRows(out, 'p', 'hands').every((h) => h.trump_card === null)).toBe(true);
        const after = await runCli(['validate', '--run-id', 'p', '--out', out]);
        expect(after.stderr).toBe('');
        expect(after.code).toBe(0);
      } finally {
        rmSync(out, { recursive: true, force: true });
      }
    },
    T,
  );
});

describe('validate refuses generator version 1 (FR-1464, VC-1474)', () => {
  it(
    'exits 1 with one stderr line naming generator_version and the run id, before any other check',
    async () => {
      const out = makeTempDir();
      try {
        const run = await runCli([
          ...['run', '--run-id', 'old', '--games', '2', '--shard-size', '1', '--workers', '1'],
          ...['--out', out],
        ]);
        expect(run.code).toBe(0);
        const file = path.join(out, 'old', 'manifest.json');
        const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
        expect(manifest.generator_version).toBe(GENERATOR_VERSION);
        manifest.generator_version = 1;
        writeFileSync(file, JSON.stringify(manifest, null, 2));
        // A shard file that would fail check 2 proves the refusal comes first.
        rmSync(path.join(out, 'old', 'shards', 'shard-00000.games.jsonl.gz'), { force: true });
        const r = await runCli(['validate', '--run-id', 'old', '--out', out]);
        expect(r.code).toBe(1);
        expect(r.stdout).toBe('');
        expect(r.stderr).toBe(
          `generate-data: run "old" was written by schema ${SCHEMA_VERSION}/generator 1; this build needs ${SCHEMA_VERSION}/${GENERATOR_VERSION}\n`,
        );
      } finally {
        rmSync(out, { recursive: true, force: true });
      }
    },
    T,
  );
});

describe('resume of an old generator version (FR-1462, VC-1472)', () => {
  it(
    'a manifest with generator_version 1 is refused naming generator_version',
    async () => {
      const out = makeTempDir();
      const args = ['run', '--run-id', 'g', '--out', out, '--games', '2', '--shard-size', '1'];
      expect((await runCli(args)).code).toBe(0);
      const file = path.join(out, 'g', 'manifest.json');
      const manifest = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>;
      expect(manifest.generator_version).toBe(GENERATOR_VERSION);
      manifest.generator_version = 1;
      writeFileSync(file, JSON.stringify(manifest, null, 2));
      const r = await runCli(args);
      expect(r.code).toBe(1);
      expect(r.stdout).toBe('');
      expect(r.stderr).toBe(
        `generate-data: run "g" was written by schema ${SCHEMA_VERSION}/generator 1; this build needs ${SCHEMA_VERSION}/${GENERATOR_VERSION}\n`,
      );
    },
    T,
  );
});
