// `GameServiceDeps.aiStrategy` (spec 22 NFR-2202): the composite of `argentina-fidepo` AI seats.
import { describe, expect, it } from 'vitest';
import { PRESET_IDS, getPreset } from '@/src/domain/presets';
import { makeService, type ServiceOverrides } from './support/service-fixtures';

const SEATED = 'tree-bid-v5-hybrid+plan-play-v1';
const INJECTED = 'tree-bid-v5-hybrid+to-bid-v1';

async function aiStrategies(presetId: string, overrides: ServiceOverrides) {
  const { service, state } = makeService(undefined, overrides);
  const aiCount = getPreset(presetId).players.min - 1;
  const { gameId } = await service.createGame({
    humanName: 'Ana',
    aiCount,
    rulesPreset: presetId,
  });
  const ais = (await state.loadMeta(gameId)).seats.filter((s) => s.kind === 'ai');
  expect(ais).toHaveLength(aiCount);
  return ais.map((s) => s.strategy);
}

describe('GameServiceDeps.aiStrategy', () => {
  for (const presetId of PRESET_IDS) {
    const fidepo = presetId === 'argentina-fidepo';

    it(`${presetId}: without it, seating is unchanged`, async () => {
      for (const strategy of await aiStrategies(presetId, {})) {
        expect(strategy).toBe(fidepo ? SEATED : 'random');
      }
    });

    it(`${presetId}: an injected strategy is ${fidepo ? 'stored on every AI seat' : 'ignored'}`, async () => {
      for (const strategy of await aiStrategies(presetId, { aiStrategy: INJECTED })) {
        expect(strategy).toBe(fidepo ? INJECTED : 'random');
      }
    });
  }
});
