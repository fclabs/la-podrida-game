// Spec 15 VC-1519, VC-1520: `leader` rides on create/move responses only; it is never stored.
import { describe, expect, it } from 'vitest';
import { getGameHandler, submitMoveHandler } from '@/app/api/_lib/handlers';
import { PlayerUpdateResponseSchema } from '@/app/api/_lib/schemas';
import type { GameEvent, PlayerUpdate } from '@/src/domain/types';
import { commitKey } from '@/src/state/keys';
import { firstLegalMoveId } from '../unit/service/support/service-fixtures';
import {
  bearer,
  createGameVia,
  ctx,
  getReq,
  makeApi,
  postJson,
  readJson,
  type Api,
} from './support/api-fixtures';

const isPlay = (e: GameEvent) => e.type === 'card-played';

interface Played {
  body: { version: number; moveId: string; clientRequestId: string };
  update: PlayerUpdate;
}

/** Plays a whole game over HTTP; returns the 201 update and every 200 move with its request. */
async function playOverHttp(api: Api) {
  const created = await createGameVia(api);
  const moves: Played[] = [];
  let update = created.update;
  while (update.view.phase !== 'game-over') {
    const body = {
      version: update.version,
      moveId: firstLegalMoveId(update),
      clientRequestId: `m-${moves.length + 1}`,
    };
    const res = await submitMoveHandler(
      postJson(`/api/games/${created.gameId}/moves`, body, { headers: bearer(created.seatToken) }),
      ctx(created.gameId),
      api.deps,
    );
    expect(res.status).toBe(200);
    update = PlayerUpdateResponseSchema.parse(await readJson(res));
    moves.push({ body, update });
  }
  return { created, moves };
}

async function getJson(api: Api, id: string, token: string, query = '') {
  const res = await getGameHandler(
    getReq(`/api/games/${id}${query}`, bearer(token)),
    ctx(id),
    api.deps,
  );
  expect(res.status).toBe(200);
  return readJson<{ events: GameEvent[]; view: Record<string, unknown> }>(res);
}

describe('VC-1519: responses carry leader and currentTrickLeader', () => {
  it('201, every 200 and GET', async () => {
    const api = makeApi();
    const { created, moves } = await playOverHttp(api);
    const all = [created.update, ...moves.map((m) => m.update)];
    const plays = all.flatMap((u) => u.events.filter(isPlay));
    expect(plays.length).toBeGreaterThan(0);
    for (const e of plays) {
      expect(typeof (e as { leader?: unknown }).leader).toBe('number');
    }
    for (const u of all) expect(u.view.currentTrickLeader).not.toBeUndefined();
    expect(all.some((u) => typeof u.view.currentTrickLeader === 'number')).toBe(true);

    const got = await getJson(api, created.gameId, created.seatToken);
    expect(got.view).toHaveProperty('currentTrickLeader');
    expect(got.events).toEqual([]);
    expect(Object.keys(got).sort()).toEqual(Object.keys(created.update).sort());
  });
});

describe('VC-1520: leader is not stored', () => {
  it('eventsSince, GET ?since= and raw commits have no leader; the move response had it', async () => {
    const api = makeApi();
    const { created, moves } = await playOverHttp(api);
    const tip = moves.at(-1)!.update.version;

    const since = await getJson(api, created.gameId, created.seatToken, '?since=0');
    const sincePlays = since.events.filter(isPlay);
    expect(sincePlays.length).toBeGreaterThan(0);
    for (const e of sincePlays) expect('leader' in e).toBe(false);
    expect(await api.service.getUpdate(created.gameId, created.seatToken, 0)).toMatchObject({
      version: tip,
    });

    for (let v = 0; v <= tip; v++) {
      const raw = await api.store.get(commitKey(created.gameId, v));
      const doc = JSON.parse(new TextDecoder().decode(raw?.body)) as { events: object[] };
      for (const e of doc.events) expect('leader' in e).toBe(false);
    }
    const responsePlays = moves.flatMap((m) => m.update.events.filter(isPlay));
    expect(responsePlays.every((e) => 'leader' in e)).toBe(true);
  });

  it('a retried move returns 200 with stored events (no leader) and a view with currentTrickLeader', async () => {
    const api = makeApi();
    const { created, moves } = await playOverHttp(api);
    const target = moves.find((m) => m.update.events.some(isPlay));
    expect(target).toBeDefined();
    const res = await submitMoveHandler(
      postJson(`/api/games/${created.gameId}/moves`, target!.body, {
        headers: bearer(created.seatToken),
      }),
      ctx(created.gameId),
      api.deps,
    );
    expect(res.status).toBe(200);
    const retried = PlayerUpdateResponseSchema.parse(await readJson(res));
    const plays = retried.events.filter(isPlay);
    expect(plays.length).toBeGreaterThan(0);
    for (const e of plays) expect('leader' in e).toBe(false);
    expect(retried.view).toHaveProperty('currentTrickLeader');
  });
});
