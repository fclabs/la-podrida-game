// Test helper (shared by the bench-moves and smoke tests): a `fetch` that routes requests to the
// REAL route handlers over a store, with no network. The URL origin is ignored; only the path
// matters. Unknown routes answer 404. The cron route is served by `cleanupHandler` over the same store.
//
//   const api = inProcessApi();                  // fresh MemoryObjectStore
//   const api = inProcessApi({ store });         // share a store with the script under test
//   runBench({ fetch: api.fetch, ... })
import { StatsManager } from '@/src/state/stats-manager';
import { cleanupHandler, type CleanupDeps } from '@/app/api/_lib/cleanup';
import {
  createGameHandler,
  getGameHandler,
  presetsHandler,
  submitMoveHandler,
  type HandlerDeps,
} from '@/app/api/_lib/handlers';
import { loadConfig } from '@/src/config';
import { MemoryObjectStore } from '@/src/storage/memory-store';
import type { ObjectStore } from '@/src/storage/object-store';
import { FAST_AI_STRATEGY, makeService } from '../../service/support/service-fixtures';

export interface InProcessApi {
  /** Same shape as the global `fetch`. */
  fetch: typeof fetch;
  store: ObjectStore;
  deps: HandlerDeps;
  /** Every request seen, in order. */
  requests: Array<{ method: string; path: string; headers: Headers }>;
}

export interface InProcessOptions {
  store?: ObjectStore;
  /** `CRON_SECRET` of the in-process config; without it the cron route answers 401 to everyone. */
  cronSecret?: string;
}

export function inProcessApi(options: InProcessOptions = {}): InProcessApi {
  const store = options.store ?? new MemoryObjectStore();
  const { service } = makeService(store, { aiStrategy: FAST_AI_STRATEGY });
  const config = loadConfig({
    STORAGE_DRIVER: 'memory',
    LOG_LEVEL: 'error',
    ...(options.cronSecret !== undefined ? { CRON_SECRET: options.cronSecret } : {}),
  });
  const deps: HandlerDeps = {
    getService: () => service,
    getStats: (players) => new StatsManager(store).report(players),
    getConfig: () => config,
    now: () => 0,
    log: () => undefined,
  };
  const cleanupDeps: CleanupDeps = {
    getConfig: () => config,
    getStore: () => store,
    now: () => new Date(),
    log: () => undefined,
    batchSize: 500,
    pageSize: 1000,
  };
  const requests: InProcessApi['requests'] = [];

  const route = async (req: Request): Promise<Response> => {
    const path = new URL(req.url).pathname;
    requests.push({ method: req.method, path, headers: req.headers });
    const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
    if (req.method === 'POST' && path === '/api/games') return createGameHandler(req, deps);
    if (req.method === 'GET' && path === '/api/presets') return presetsHandler(req, deps);
    if (req.method === 'GET' && path === '/api/cron/cleanup')
      return cleanupHandler(req, cleanupDeps);
    const move = /^\/api\/games\/([^/]+)\/moves$/.exec(path);
    if (req.method === 'POST' && move) return submitMoveHandler(req, ctx(move[1]), deps);
    const game = /^\/api\/games\/([^/]+)$/.exec(path);
    if (req.method === 'GET' && game) return getGameHandler(req, ctx(game[1]), deps);
    return new Response('not found', { status: 404 });
  };

  const fetchFn = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> =>
    route(new Request(input, init));
  return { fetch: fetchFn as typeof fetch, store, deps, requests };
}
