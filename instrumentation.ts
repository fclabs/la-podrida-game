// Next.js startup hook: runs the daily retention cleanup inside the server process.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.NODE_ENV !== 'production') return;
  const { startCleanupScheduler } = await import('@/app/api/_lib/cleanup-scheduler');
  startCleanupScheduler();
}
