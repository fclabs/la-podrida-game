// Computes the statistics of finished games that have none (`pnpm backfill-stats`). Safe to run
// any number of times. Uses the store of the environment (STORAGE_DRIVER, FILE_STORE_DIR).
import { runStatsBackfill } from '@/app/api/_lib/stats-backfill';
import { getConfig } from '@/src/config';
import { createObjectStore } from '@/src/storage';

const result = await runStatsBackfill(createObjectStore(getConfig()));
console.log(JSON.stringify(result));
