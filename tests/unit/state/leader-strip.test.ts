// BR-1503: `leader` is never stored; commit() and create() still return it.
import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@/src/domain/types';
import { GameStateManager } from '@/src/state/game-state-manager';
import { commitKey } from '@/src/state/keys';
import { MemoryObjectStore } from '@/src/storage/memory-store';
import { GAME_ID, makeCommitBody, makeInitial, makeMeta } from './support/fixtures';

const played = (leader: number): GameEvent => ({
  type: 'card-played',
  seat: 0,
  card: { suit: 'H', rank: '7' },
  leader,
});

async function storedEvents(store: MemoryObjectStore, v: number): Promise<unknown[]> {
  const obj = await store.get(commitKey(GAME_ID, v));
  const text = new TextDecoder().decode(obj?.body);
  const events = (JSON.parse(text) as { events: unknown[] }).events;
  expect(JSON.stringify(events)).not.toContain('"leader"');
  return events;
}

describe('leader is stripped when serializing', () => {
  it('create: stored bytes have no leader, the returned commit keeps it', async () => {
    const store = new MemoryObjectStore();
    const manager = new GameStateManager(store);
    const initial = { ...makeInitial(), events: [played(0)] };
    const commit = await manager.create(makeMeta(), initial);
    expect(commit.events).toEqual([played(0)]);
    expect(await storedEvents(store, 0)).toEqual([
      { type: 'card-played', seat: 0, card: { suit: 'H', rank: '7' } },
    ]);
  });

  it('commit: stripped bytes, returned commit keeps leader, identical retry succeeds', async () => {
    const store = new MemoryObjectStore();
    const manager = new GameStateManager(store);
    const initial = makeInitial();
    await manager.create(makeMeta(), initial);
    const body = makeCommitBody(initial, 1, [played(0), played(1)]);
    const commit = await manager.commit(GAME_ID, body);
    expect(commit.events).toEqual([played(0), played(1)]);
    const stored = await storedEvents(store, 1);
    expect(stored).toHaveLength(2);
    expect(stored.some((e) => 'leader' in (e as object))).toBe(false);
    expect(await manager.commit(GAME_ID, body)).toEqual(commit);
    expect(await manager.eventsSince(GAME_ID, 0)).toEqual(stored);
  });
});
