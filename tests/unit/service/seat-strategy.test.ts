// Seat strategy by preset (spec 15 FR-1557 as superseded by spec 17 FR-1752; VC-1555, VC-1752).
import { describe, expect, it } from 'vitest';
import { PRESET_IDS, getPreset } from '@/src/domain/presets';
import { chainSeats } from './support/replay-fixtures';
import { makeService, playToEnd, storeHandmadeGame } from './support/service-fixtures';

describe('VC-1555 createGame seats tree-bid-v3+plan-play-v1 only in argentina-fidepo', () => {
  for (const presetId of PRESET_IDS) {
    it(`${presetId}: every AI seat is ${presetId === 'argentina-fidepo' ? 'tree-bid-v3+plan-play-v1' : 'random'}`, async () => {
      const { service, state } = makeService();
      const aiCount = getPreset(presetId).players.min - 1;
      const { gameId } = await service.createGame({
        humanName: 'Ana',
        aiCount,
        rulesPreset: presetId,
      });
      const meta = await state.loadMeta(gameId);
      const ais = meta.seats.filter((s) => s.kind === 'ai');
      expect(ais).toHaveLength(aiCount);
      const expected = presetId === 'argentina-fidepo' ? 'tree-bid-v3+plan-play-v1' : 'random';
      for (const seat of ais) expect(seat.strategy).toBe(expected);
    });
  }

  it('the default preset (no rulesPreset) seats tree-bid-v3+plan-play-v1', async () => {
    const { service, state } = makeService();
    const { gameId } = await service.createGame({ humanName: 'Ana', aiCount: 3 });
    const meta = await state.loadMeta(gameId);
    expect(meta.seats.filter((s) => s.kind === 'ai').map((s) => s.strategy)).toEqual([
      'tree-bid-v3+plan-play-v1',
      'tree-bid-v3+plan-play-v1',
      'tree-bid-v3+plan-play-v1',
    ]);
  });

  it('a stored game whose seats say strategy random still loads and plays to the end', async () => {
    const { service, state } = makeService();
    const token = 'stored-random-token';
    const gameId = 'storedrandomgame'.padEnd(26, 'a');
    await storeHandmadeGame(state, {
      gameId,
      seats: chainSeats(),
      tokens: [token, null, null, null],
      seed: 'stored-random',
    });
    const meta = await state.loadMeta(gameId);
    expect(meta.seats.filter((s) => s.kind === 'ai').every((s) => s.strategy === 'random')).toBe(
      true,
    );
    const update = await service.getUpdate(gameId, token);
    const responses = await playToEnd(service, { gameId, seat: 0, seatToken: token, update });
    expect(responses.at(-1)?.view.phase).toBe('game-over');
  });

  it('a stored game whose seats say strategy tree-bid-v1 still loads and plays to the end', async () => {
    const { service, state } = makeService();
    const token = 'stored-treebid-token';
    const gameId = 'storedtreebidgame'.padEnd(26, 'a');
    await storeHandmadeGame(state, {
      gameId,
      seats: chainSeats().map((s) => (s.kind === 'ai' ? { ...s, strategy: 'tree-bid-v1' } : s)),
      tokens: [token, null, null, null],
      seed: 'stored-treebid',
    });
    const meta = await state.loadMeta(gameId);
    expect(
      meta.seats.filter((s) => s.kind === 'ai').every((s) => s.strategy === 'tree-bid-v1'),
    ).toBe(true);
    const update = await service.getUpdate(gameId, token);
    const responses = await playToEnd(service, { gameId, seat: 0, seatToken: token, update });
    expect(responses.at(-1)?.view.phase).toBe('game-over');
  });
});
