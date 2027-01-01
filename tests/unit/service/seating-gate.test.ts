// VC-2026 (BR-2006): seating split-play-v1 for argentina-fidepo requires the recorded gate.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseSixPlayerP95 } from '@/scripts/eval-plays';
import { makeService } from './support/service-fixtures';
import {
  expectedSeated,
  PLAN_SEATED,
  seatingViolations,
  SPLIT_SEATED,
} from './support/seating-rule';

const GATE_FILE = path.join(
  process.cwd(),
  'specs/20-split-play-model-plan-artifacts/evaluation/gate.txt',
);
const gateText = readFileSync(GATE_FILE, 'utf8');

async function seatedStrategy(): Promise<string> {
  const { service, state } = makeService();
  const { gameId } = await service.createGame({
    humanName: 'Ana',
    aiCount: 3,
    rulesPreset: 'argentina-fidepo',
  });
  const meta = await state.loadMeta(gameId);
  const strategies = new Set(meta.seats.filter((s) => s.kind === 'ai').map((s) => s.strategy));
  expect([...strategies]).toHaveLength(1);
  return [...strategies][0] ?? '';
}

describe('VC-2026 the seated strategy agrees with evaluation/gate.txt', () => {
  it('the real gate.txt has a gate line and a parseable 6-player p95', () => {
    expect(gateText).toMatch(/^gate: (met|not met) /m);
    expect(parseSixPlayerP95(gateText)).not.toBeNull();
  });

  it('createGame for argentina-fidepo seats a strategy consistent with the real gate.txt', async () => {
    const seated = await seatedStrategy();
    expect(
      seatingViolations(gateText, seated),
      `seated ${seated} contradicts ${GATE_FILE}`,
    ).toEqual([]);
    // Spec 21 replaced the bid part (v3 -> v5-hybrid). The spec 20 gate still decides between
    // split-play and search; spec 22 (BR-2206) replaced the search policy plan-play-v1 with -v3.
    expect(seated).toBe(
      expectedSeated(gateText)
        .replace('tree-bid-v3+', 'tree-bid-v5-hybrid+')
        .replace('plan-play-v1', 'plan-play-v3'),
    );
  });
});

describe('VC-2026 the check fails on a mismatch (mutated copies of the gate text)', () => {
  const metText = gateText.replace(/^gate: not met .*$/m, 'gate: met (FR-2041) [bid: tree-bid-v3]');
  const slowText = metText
    .replace(/(\d+\.\d\d) \/ (\d+\.\d\d)$/m, '0.10 / 0.20')
    .replace(
      /(players: 6[\s\S]*?tree-bid-v3\+split-play-v1 .*?)(\d+\.\d\d) \/ (\d+\.\d\d)$/m,
      '$10.90 / 2.50',
    );

  it('the mutated texts are what the tests think they are', () => {
    expect(parseSixPlayerP95(gateText)).toBeLessThanOrEqual(2);
    expect(metText).toMatch(/^gate: met /m);
    expect(parseSixPlayerP95(metText)).toBe(parseSixPlayerP95(gateText));
    expect(parseSixPlayerP95(slowText)).toBe(2.5);
  });

  it('gate not met + split seated fails', () => {
    expect(seatingViolations(gateText, SPLIT_SEATED)).toEqual([
      'split-play-v1 seated but gate.txt lacks "gate: met"',
    ]);
  });

  it('gate met with p95 above 2 ms + split seated fails', () => {
    expect(seatingViolations(slowText, SPLIT_SEATED)).toEqual([
      'split-play-v1 seated but 6-player p95 2.5 ms exceeds 2 ms',
    ]);
  });

  it('gate met with p95 <= 2 ms + split seated passes; plan-play seated never fails', () => {
    expect(seatingViolations(metText, SPLIT_SEATED)).toEqual([]);
    expect(seatingViolations(gateText, PLAN_SEATED)).toEqual([]);
    expect(seatingViolations(slowText, PLAN_SEATED)).toEqual([]);
  });

  it('the rule picks split only when met and fast', () => {
    expect(expectedSeated(gateText)).toBe(PLAN_SEATED);
    expect(expectedSeated(slowText)).toBe(PLAN_SEATED);
    expect(expectedSeated(metText)).toBe(SPLIT_SEATED);
  });
});
