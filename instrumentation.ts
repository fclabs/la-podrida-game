// Next.js startup hook: runs the daily maintenance (statistics backfill, then the retention
// cleanup) inside the server process, and a first backfill right at startup.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return;
  const { startCleanupScheduler } = await import('@/app/api/_lib/cleanup-scheduler');
  const { runScheduledCleanup } = await import('@/app/api/_lib/cleanup');
  const { runScheduledStatsBackfill } = await import('@/app/api/_lib/stats-backfill');
  // Backfill before the cleanup, so games about to expire are counted first.
  startCleanupScheduler(async () => {
    await runScheduledStatsBackfill();
    await runScheduledCleanup();
  });
  void runScheduledStatsBackfill();
}
