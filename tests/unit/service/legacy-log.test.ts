// VC-1518: a stored log written before spec 15 (no `leader`) still validates and replays.
import { describe, expect, it } from 'vitest';
import { replayGame } from '@/src/service/replay';
import { CommitSchema } from '@/src/state/schemas';
import { buildLegacyLog } from './support/legacy-log-fixture';

describe('VC-1518: a log without leader', () => {
  const { meta, commits, withLeader } = buildLegacyLog();

  it('the fixture has card-played events and none carries leader', () => {
    const events = (commits as { events: { type: string }[] }[]).flatMap((c) => c.events);
    expect(events.filter((e) => e.type === 'card-played').length).toBeGreaterThan(0);
    expect(events.some((e) => 'leader' in e)).toBe(false);
    expect(withLeader.flatMap((c) => c.events).some((e) => 'leader' in e)).toBe(true);
  });

  it('passes CommitSchema', () => {
    for (const c of commits) expect(CommitSchema.safeParse(c).success).toBe(true);
  });

  it('replayGame reproduces the same states as with leader', () => {
    const parsed = commits.map((c) => CommitSchema.parse(c));
    expect(replayGame(meta, parsed)).toEqual(replayGame(meta, withLeader));
    expect(replayGame(meta, parsed)).toEqual(withLeader.map((c) => c.state));
  });
});
