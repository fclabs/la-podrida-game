// End-to-end smoke of the card-play training pipeline (spec 20 VC-2027, NFR-2005).
// `scripts/smoke-play-pipeline.sh` chains generate-data --record plays -> play-extract ->
// play-train --smoke -> play-export --smoke twice (OMP_NUM_THREADS=1, byte comparison inside the
// script) at toy scale. It spawns `pnpm` and `uv` (CI has no `uv`), so that test only runs with
// `PLAY_MODEL_E2E=1` (developer-run: `PLAY_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline/play-model-smoke.test.ts`).
// The always-on test plays the same full game with the committed synthetic models.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { parsePlayModel, type PlayModel } from '@/src/players/models/play-model';
import type { AIStrategy } from '@/src/players/player';
import { createSplitPlayPolicy } from '@/src/players/policies/split-play';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';

const REPO = process.cwd();
const SCRIPT = path.join(REPO, 'scripts', 'smoke-play-pipeline.sh');

function loadModel(file: string): PlayModel {
  return parsePlayModel(JSON.parse(readFileSync(file, 'utf8')));
}

/** Plays one complete 3-player argentina-fidepo game; `tree-bid-v3` bids, the split policy plays. */
function playFullGame(trump: PlayModel, notrump: PlayModel): { plays: number; trumpless: number } {
  const policy = createSplitPlayPolicy({ trump, notrump });
  const bid = getStrategy('tree-bid-v3');
  let plays = 0;
  let trumpless = 0;
  const strategy: AIStrategy = {
    name: `tree-bid-v3+${policy.name}`,
    choose(view, moves, rng, knowledge) {
      if (moves.length > 0 && moves[0].move.type === 'bid') {
        return bid.choose(view, moves, rng, knowledge);
      }
      if (knowledge === undefined) throw new Error('missing PlayKnowledge');
      const chosen = policy.choose(view, moves, rng, knowledge);
      expect(moves).toContain(chosen); // every card legal
      plays += 1;
      if (knowledge.trumpSuit === null) trumpless += 1;
      return chosen;
    },
  };
  const seats: SeatInfo[] = Array.from({ length: 3 }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
  }));
  const start = createGame({
    gameId: 'play-smoke',
    rules: getPreset('argentina-fidepo'),
    seats,
    seed: 'play-smoke-game',
  });
  const { state } = runAiLoop(
    start.state,
    seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
  );
  expect(state.phase).toBe('game-over');
  return { plays, trumpless };
}

describe('split-play-v1 plays a complete game (synthetic fixture models)', () => {
  it('3-player argentina-fidepo game, every card legal, both regimes used', () => {
    const fx = path.join(REPO, 'tests', 'fixtures');
    const { plays, trumpless } = playFullGame(
      loadModel(path.join(fx, 'play-synthetic-model-trump.json')),
      loadModel(path.join(fx, 'play-synthetic-model-notrump.json')),
    );
    expect(plays).toBeGreaterThan(100);
    expect(trumpless).toBeGreaterThan(0);
    expect(trumpless).toBeLessThan(plays);
  });
});

describe.skipIf(process.env.PLAY_MODEL_E2E !== '1')('VC-2027 play pipeline smoke', () => {
  it('script exits 0, writes three models; split-play-v1 plays a full game with them', () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'play-model-e2e-'));
    try {
      const r = spawnSync('bash', [SCRIPT, tmp], { cwd: REPO, encoding: 'utf8' });
      if (r.error !== undefined) throw new Error(`cannot run the smoke script: ${r.error.message}`);
      if (r.status !== 0)
        throw new Error(`smoke script exited ${r.status}: ${r.stderr}${r.stdout}`);
      expect(r.stdout).toContain('smoke-play-pipeline: OK');
      const models = path.join(tmp, 'run-a', 'models');
      const trump = loadModel(path.join(models, 'play-trump-v1.json'));
      const notrump = loadModel(path.join(models, 'play-notrump-v1.json'));
      loadModel(path.join(models, 'play-single-v1.json'));
      const { plays } = playFullGame(trump, notrump);
      expect(plays).toBeGreaterThan(100);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 240_000);
});
