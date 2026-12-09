// Statistics backfill: computes the per-game statistics record for every finished game that has
// none (games played before the feature, or whose game-over hook failed). Idempotent: records are
// create-only and a game that already has one is not even loaded, so it can run any number of
// times, at startup, daily, or by hand (`pnpm backfill-stats`). Unfinished games are skipped and
// picked up by a later run once they end. Games already removed by the retention cleanup are gone
// and cannot be recovered; the daily job runs this before the cleanup for that reason.
import { type Config, getConfig } from '@/src/config';
import { GameNotFoundError } from '@/src/state/errors';
import { GameStateManager } from '@/src/state/game-state-manager';
import { GAME_ID_PATTERN, indexCreatedPrefix } from '@/src/state/keys';
import { StatsManager } from '@/src/state/stats-manager';
import { createObjectStore } from '@/src/storage';
import type { ObjectStore } from '@/src/storage/object-store';
import { computeGameStats } from '@/src/stats/game-stats';
import { type LogSink, consoleLog } from './log';

export interface BackfillResult {
  /** Games found in the creation index. */
  scanned: number;
  /** Records written by this run. */
  recorded: number;
  /** Games that already had a record. */
  alreadyRecorded: number;
  /** Games still in progress. */
  unfinished: number;
  /** Games that could not be read or computed (the run goes on). */
  failed: number;
}

/** The game id of an `index/created/{day}/{id}` marker key, or `null`. */
function markerGameId(key: string): string | null {
  const parts = key.slice(indexCreatedPrefix.length).split('/');
  const id = parts.length === 2 ? parts[1] : undefined;
  return id !== undefined && GAME_ID_PATTERN.test(id) ? id : null;
}

export async function runStatsBackfill(store: ObjectStore): Promise<BackfillResult> {
  const state = new GameStateManager(store);
  const stats = new StatsManager(store);
  const recorded = await stats.recordedIds();
  const result: BackfillResult = {
    scanned: 0,
    recorded: 0,
    alreadyRecorded: 0,
    unfinished: 0,
    failed: 0,
  };

  let cursor: string | undefined;
  do {
    const page = await store.list(
      indexCreatedPrefix,
      cursor === undefined ? undefined : { cursor },
    );
    for (const key of page.keys) {
      const id = markerGameId(key);
      if (id === null) continue;
      result.scanned++;
      if (recorded.has(id)) {
        result.alreadyRecorded++;
        continue;
      }
      try {
        const [meta, tip] = await Promise.all([state.loadMeta(id), state.loadLatest(id)]);
        if (tip.state.phase !== 'game-over') {
          result.unfinished++;
          continue;
        }
        const written = await stats.record(
          computeGameStats({
            gameId: id,
            presetId: meta.presetId,
            playedAt: meta.createdAt,
            seats: meta.seats,
            scoreboard: tip.scoreboard,
          }),
        );
        if (written) result.recorded++;
        else result.alreadyRecorded++;
      } catch (error) {
        // A marker whose game was half-deleted (or is corrupt) must not stop the run.
        if (!(error instanceof GameNotFoundError)) result.failed++;
      }
    }
    cursor = page.cursor;
  } while (cursor !== undefined);
  return result;
}

/** The scheduled run: logs one line and never throws. */
export async function runScheduledStatsBackfill(
  getStore: (config: Config) => ObjectStore = createObjectStore,
  log: LogSink = consoleLog,
): Promise<void> {
  try {
    const result = await runStatsBackfill(getStore(getConfig()));
    log('info', { route: 'jobs/stats-backfill', ...result });
  } catch (error) {
    log('error', {
      route: 'jobs/stats-backfill',
      errorName: error instanceof Error ? error.name : typeof error,
      errorMessage: (error instanceof Error ? error.message : String(error)).slice(0, 500),
    });
  }
}
