import { getJson, ObjectExistsError, putJson, type ObjectStore } from '@/src/storage/object-store';
import { GameStatsSchema, type GameStats } from '@/src/stats/game-stats';
import { aggregate, type StatsReport } from '@/src/stats/aggregate';
import { assertValidGameId, parseStatsGameKey, statsGameKey, statsGamesPrefix } from './keys';

/*
 * Persistence of the per-game statistics records (`stats/games/{id}.json`) and the global report
 * built from them. Writes are create-only, so recording a game twice (the game-over hook and the
 * backfill racing, a retried request, a re-run backfill) leaves exactly one record: idempotent.
 * The records live outside `games/{id}/`, so the retention cleanup does not delete them.
 */

const READ_CONCURRENCY = 16;

async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (t: T) => Promise<R>) {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export class StatsManager {
  readonly #store: ObjectStore;

  constructor(store: ObjectStore) {
    this.#store = store;
  }

  /** Stores `stats` create-only. `true` when written now, `false` when a record already existed. */
  async record(stats: GameStats): Promise<boolean> {
    assertValidGameId(stats.gameId);
    const parsed = GameStatsSchema.parse(stats);
    try {
      await putJson(this.#store, statsGameKey(parsed.gameId), parsed, { mode: 'create-only' });
      return true;
    } catch (err) {
      if (err instanceof ObjectExistsError) return false;
      throw err;
    }
  }

  async has(gameId: string): Promise<boolean> {
    return this.#store.exists(statsGameKey(gameId));
  }

  /** Every game id that already has a record. */
  async recordedIds(): Promise<Set<string>> {
    const ids = new Set<string>();
    let cursor: string | undefined;
    do {
      const page = await this.#store.list(
        statsGamesPrefix,
        cursor === undefined ? undefined : { cursor },
      );
      for (const key of page.keys) {
        const id = parseStatsGameKey(key);
        if (id !== null) ids.add(id);
      }
      cursor = page.cursor;
    } while (cursor !== undefined);
    return ids;
  }

  /** Every stored record; unreadable or invalid ones are skipped (the backfill can't fix them). */
  async readAll(): Promise<GameStats[]> {
    const ids = [...(await this.recordedIds())];
    const records = await mapLimit(ids, READ_CONCURRENCY, async (id) => {
      try {
        return await getJson(this.#store, statsGameKey(id), GameStatsSchema);
      } catch {
        return null;
      }
    });
    return records.filter((r): r is GameStats => r !== null);
  }

  /** The report over the games with `players` players (default: as many as the latest game). */
  async report(players?: number): Promise<StatsReport> {
    return aggregate(await this.readAll(), players);
  }
}
