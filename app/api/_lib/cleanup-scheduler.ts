// In-process daily scheduler for the retention cleanup (replaces the old external cron). One
// self-rescheduling timer per process; the timer is unref'd so it never keeps the process alive.
import { runScheduledCleanup } from './cleanup';

/** Hour of the day (server local time) the cleanup runs at. */
export const CLEANUP_HOUR = 3;

/** Milliseconds from `now` until the next `hour`:00:00 local time (always > 0). */
export function msUntilNextRun(now: Date, hour: number = CLEANUP_HOUR): number {
  const next = new Date(now);
  next.setHours(hour, 0, 0, 0);
  if (next.getTime() <= now.getTime()) next.setDate(next.getDate() + 1);
  return next.getTime() - now.getTime();
}

let started = false;

/** Starts the daily loop once per process; later calls are no-ops. Returns a stop function. */
export function startCleanupScheduler(run: () => Promise<void> = runScheduledCleanup): () => void {
  if (started) return () => undefined;
  started = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = (): void => {
    timer = setTimeout(() => {
      void run().finally(schedule);
    }, msUntilNextRun(new Date()));
    timer.unref();
  };
  schedule();
  return () => {
    clearTimeout(timer);
    started = false;
  };
}
