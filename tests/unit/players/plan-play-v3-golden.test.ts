// plan-play-v3 golden decisions (spec 22 BR-2202, VC-2215): 50 recorded decisions, replayed twice,
// give the recorded moves both times. Regenerate the fixture only when plan-play-v3 is
// intentionally changed before release (after release a change is a new policy name):
//   UPDATE_GOLDEN_V3=1 pnpm vitest run tests/unit/players/plan-play-v3-golden.test.ts
//   pnpm prettier --write tests/fixtures/plan-play-v3-golden.json
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ROLLOUT_WORK_V3 } from '@/src/players/policies/plan-play-v3';
import {
  recordGoldenV3,
  replayGoldenV3,
  type GoldenDecision,
} from '../support/plan-play-v3-golden';

vi.setConfig({ testTimeout: 300_000 });

const file = path.join(process.cwd(), 'tests/fixtures/plan-play-v3-golden.json');
if (process.env.UPDATE_GOLDEN_V3 === '1') {
  const decisions = recordGoldenV3(50);
  writeFileSync(
    file,
    JSON.stringify({ rolloutWorkV3: ROLLOUT_WORK_V3, decisions }, null, 1) + '\n',
  );
}
const golden = JSON.parse(readFileSync(file, 'utf8')) as {
  rolloutWorkV3: number;
  decisions: GoldenDecision[];
};

describe('plan-play-v3 golden decisions (VC-2215)', () => {
  it('holds 50 decisions recorded with the frozen ROLLOUT_WORK_V3', () => {
    expect(golden.decisions).toHaveLength(50);
    expect(golden.rolloutWorkV3).toBe(ROLLOUT_WORK_V3);
  });

  it('replays every decision to the recorded move, twice', () => {
    const expected = golden.decisions.map((d) => d.expectedMoveId);
    const first = golden.decisions.map((d) => replayGoldenV3(d));
    const second = golden.decisions.map((d) => replayGoldenV3(d));
    expect(second).toEqual(first);
    expect(first).toEqual(expected);
  });
});
