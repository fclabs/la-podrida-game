// The in-process daily cleanup scheduler.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { msUntilNextRun, startCleanupScheduler } from '@/app/api/_lib/cleanup-scheduler';

const HOUR = 3_600_000;

describe('msUntilNextRun', () => {
  it('waits until 03:00 today when it is earlier', () => {
    expect(msUntilNextRun(new Date(2026, 0, 10, 1, 0, 0))).toBe(2 * HOUR);
  });
  it('waits until 03:00 tomorrow when it is later or exactly 03:00', () => {
    expect(msUntilNextRun(new Date(2026, 0, 10, 4, 0, 0))).toBe(23 * HOUR);
    expect(msUntilNextRun(new Date(2026, 0, 10, 3, 0, 0))).toBe(24 * HOUR);
  });
});

describe('startCleanupScheduler', () => {
  afterEach(() => vi.useRealTimers());

  it('runs at 03:00, reschedules daily, and starts only once', async () => {
    vi.useFakeTimers({ now: new Date(2026, 0, 10, 2, 0, 0) });
    const run = vi.fn(async () => undefined);
    const stop = startCleanupScheduler(run);
    startCleanupScheduler(run);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(24 * HOUR);
    expect(run).toHaveBeenCalledTimes(2);
    stop();
    await vi.advanceTimersByTimeAsync(48 * HOUR);
    expect(run).toHaveBeenCalledTimes(2);
  });
});
