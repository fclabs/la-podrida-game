// plan-play-v2 golden decisions (spec 19 BR-1901): 50 recorded decisions replay to the same moves.
// Regenerate the fixture only when plan-play-v2 is intentionally changed before release:
//   UPDATE_GOLDEN_V2=1 pnpm vitest run tests/unit/players/plan-play-v2-golden.test.ts
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROLLOUT_WORK_V2 } from '@/src/players/policies/plan-play-v2';
import {
  recordGoldenV2,
  replayGoldenV2,
  type GoldenDecision,
} from '../support/plan-play-v2-golden';

const file = path.join(process.cwd(), 'tests/fixtures/plan-play-v2-golden.json');
if (process.env.UPDATE_GOLDEN_V2 === '1' || !existsSync(file)) {
  const decisions = recordGoldenV2(50);
  writeFileSync(
    file,
    JSON.stringify({ rolloutWorkV2: ROLLOUT_WORK_V2, decisions }, null, 1) + '\n',
  );
}
const golden = JSON.parse(readFileSync(file, 'utf8')) as {
  rolloutWorkV2: number;
  decisions: GoldenDecision[];
};

describe('plan-play-v2 golden decisions', () => {
  it('holds 50 decisions recorded with the current ROLLOUT_WORK_V2', () => {
    expect(golden.decisions).toHaveLength(50);
    expect(golden.rolloutWorkV2).toBe(ROLLOUT_WORK_V2);
  });

  it('replays every decision to the recorded move', () => {
    const got = golden.decisions.map((d) => replayGoldenV2(d));
    expect(got).toEqual(golden.decisions.map((d) => d.expectedMoveId));
  });
});
