// VC-2219 (BR-2206): seating plan-play-v3 for argentina-fidepo requires the recorded gate.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { PresetId } from '@/src/domain/rules';
import { makeService } from './support/service-fixtures';
import { seatingViolationsV3, V3_SEATED } from './support/seating-rule-v3';

const GATE_FILE = path.join(
  process.cwd(),
  'specs/22-card-play-search-plan-artifacts/evaluation/gate.txt',
);
const gateText = readFileSync(GATE_FILE, 'utf8');

async function seatedStrategy(rulesPreset: PresetId): Promise<string> {
  const { service, state } = makeService();
  const { gameId } = await service.createGame({ humanName: 'Ana', aiCount: 3, rulesPreset });
  const meta = await state.loadMeta(gameId);
  const strategies = new Set(meta.seats.filter((s) => s.kind === 'ai').map((s) => s.strategy));
  expect([...strategies]).toHaveLength(1);
  return [...strategies][0] ?? '';
}

describe('VC-2219 the seated strategy agrees with evaluation/gate.txt', () => {
  it('the real gate.txt has exactly one gate line', () => {
    expect(gateText.match(/^gate: (met|not met) .*\[bid: tree-bid-v5-hybrid\]$/gm)).toHaveLength(1);
  });

  it('createGame for argentina-fidepo seats a strategy consistent with the real gate.txt', async () => {
    const seated = await seatedStrategy('argentina-fidepo');
    expect(
      seatingViolationsV3(gateText, seated),
      `seated ${seated} contradicts ${GATE_FILE}`,
    ).toEqual([]);
  });

  it.each(['spain-ludoteka', 'gamerules', 'mexico-bazas'] as const)(
    '%s stays random',
    async (preset) => {
      expect(await seatedStrategy(preset)).toBe('random');
    },
  );
});

describe('VC-2219 the check on mutated copies of the gate text', () => {
  const withGateLine = (line: string): string => gateText.replace(/^gate: .*$/m, line);
  const metText = withGateLine('gate: met (FR-2213) [bid: tree-bid-v5-hybrid]');
  const notMetText = withGateLine('gate: not met (FR-2213; failing: 6p) [bid: tree-bid-v5-hybrid]');
  const partialText = withGateLine('gate: not evaluated (partial run) [bid: tree-bid-v5-hybrid]');

  it('not met (or not evaluated) + plan-play-v3 seated fails', () => {
    for (const text of [notMetText, partialText]) {
      expect(seatingViolationsV3(text, V3_SEATED)).toEqual([
        'plan-play-v3 seated but gate.txt lacks "gate: met"',
      ]);
    }
  });

  it('met + plan-play-v3 seated passes', () => {
    expect(seatingViolationsV3(metText, V3_SEATED)).toEqual([]);
  });

  it('an unseated plan-play-v3 never fails, whatever the text says', () => {
    for (const text of [metText, notMetText, partialText]) {
      expect(seatingViolationsV3(text, 'tree-bid-v5-hybrid+plan-play-v1')).toEqual([]);
    }
  });
});
