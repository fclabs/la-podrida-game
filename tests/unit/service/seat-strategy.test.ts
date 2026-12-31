// Seat strategy by preset (spec 15 FR-1557 as superseded by spec 17 FR-1752; VC-1555, VC-1752).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PRESET_IDS, getPreset } from '@/src/domain/presets';
import { chainSeats } from './support/replay-fixtures';
import { expectedSeated } from './support/seating-rule';
import { makeService, playToEnd, storeHandmadeGame } from './support/service-fixtures';

// FR-2043 / VC-2018: split-play-v1 or a search policy, as evaluation/gate.txt of spec 20 dictates (not
// met => search). Spec 22 BR-2206: the seated search policy is `plan-play-v3` (seating-gate-v3.test.ts).
// Spec 21: the bid part is `tree-bid-v5-hybrid` (per-count models at 3 and 4 players, v3 at 5 and 6).
const SEATED = expectedSeated(
  readFileSync(
    path.join(process.cwd(), 'specs/20-split-play-model-plan-artifacts/evaluation/gate.txt'),
    'utf8',
  ),
)
  .replace('tree-bid-v3+', 'tree-bid-v5-hybrid+')
  .replace('plan-play-v1', 'plan-play-v3');

describe('VC-1555 createGame seats tree-bid-v5-hybrid+plan-play-v3 only in argentina-fidepo', () => {
  for (const presetId of PRESET_IDS) {
    it(`${presetId}: every AI seat is ${presetId === 'argentina-fidepo' ? SEATED : 'random'}`, async () => {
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
      const expected = presetId === 'argentina-fidepo' ? SEATED : 'random';
      for (const seat of ais) expect(seat.strategy).toBe(expected);
    });
  }

  it('VC-2018: the seated strategy is the one the gate dictates (currently tree-bid-v5-hybrid+plan-play-v3)', () => {
    expect(SEATED).toBe('tree-bid-v5-hybrid+plan-play-v3');
  });

  it('VC-2022: createGame never seats plan-play-v1-explore, for any preset or player count (service accepts 2-5 AIs)', async () => {
    for (const presetId of PRESET_IDS) {
      const { min, max } = getPreset(presetId).players;
      for (let players = min; players <= Math.min(max, 6); players++) {
        const { service, state } = makeService();
        const { gameId } = await service.createGame({
          humanName: 'Ana',
          aiCount: players - 1,
          rulesPreset: presetId,
        });
        const meta = await state.loadMeta(gameId);
        for (const seat of meta.seats) {
          expect(seat.strategy ?? '').not.toContain('plan-play-v1-explore');
        }
      }
    }
  });

  it('the default preset (no rulesPreset) seats tree-bid-v5-hybrid+plan-play-v3', async () => {
    const { service, state } = makeService();
    const { gameId } = await service.createGame({ humanName: 'Ana', aiCount: 3 });
    const meta = await state.loadMeta(gameId);
    expect(meta.seats.filter((s) => s.kind === 'ai').map((s) => s.strategy)).toEqual([
      SEATED,
      SEATED,
      SEATED,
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
