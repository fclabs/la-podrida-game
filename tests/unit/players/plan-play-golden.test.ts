// plan-play-v1 golden decisions (spec 17 VC-1772, BR-1701): 50 recorded decisions replay to the same moves.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLLOUT_WORK } from '@/src/players/policies/plan-play';
import { replayGolden, type GoldenDecision } from '../support/plan-play-golden';

const golden = JSON.parse(
  readFileSync(path.join(process.cwd(), 'tests/fixtures/plan-play-golden.json'), 'utf8'),
) as { rolloutWork: number; decisions: GoldenDecision[] };

describe('plan-play-v1 golden decisions (VC-1772)', () => {
  it('holds 50 decisions recorded with the frozen ROLLOUT_WORK', () => {
    expect(golden.decisions).toHaveLength(50);
    expect(golden.rolloutWork).toBe(ROLLOUT_WORK);
  });

  it('replays every decision to the recorded move', () => {
    const got = golden.decisions.map((d) => replayGolden(d));
    expect(got).toEqual(golden.decisions.map((d) => d.expectedMoveId));
  });
});
