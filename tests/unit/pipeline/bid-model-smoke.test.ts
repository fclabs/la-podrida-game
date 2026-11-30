// End-to-end smoke (spec 15 VC-1563): generate -> extract -> train --smoke -> export --smoke ->
// load -> play, at toy scale. It spawns `uv`, which CI does not install, so it only runs with
// `BID_MODEL_E2E=1` (developer-run: `BID_MODEL_E2E=1 pnpm vitest run tests/unit/pipeline`).
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { parseBidTreeModel } from '@/src/players/models/bid-tree-model';
import { createTreeBidStrategy } from '@/src/players/strategies/tree-bid';
import { runAiLoop } from '@/src/service/ai-loop';

const REPO = process.cwd();
const PY = path.join(REPO, 'ml', 'bid-model');
const GAMES = 20;
const PLAYER_COUNTS = [3, 4, 5, 6];

function run(cmd: string, args: string[], cwd: string): string {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8' });
  if (r.error !== undefined) {
    const hint = cmd === 'uv' ? ' (install uv: https://docs.astral.sh/uv/)' : '';
    throw new Error(`cannot run "${cmd}": ${r.error.message}${hint}`);
  }
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} exited ${r.status}: ${r.stderr}${r.stdout}`);
  }
  return r.stdout;
}

describe.skipIf(process.env.BID_MODEL_E2E !== '1')('VC-1563 bid-model pipeline smoke', () => {
  it('generate, extract, train --smoke, export --smoke, load, play to game-over', () => {
    const tmp = mkdtempSync(path.join(tmpdir(), 'bid-model-e2e-'));
    try {
      const ds = path.join(tmp, 'ds');
      const feat = path.join(tmp, 'feat');
      const model = path.join(tmp, 'model');
      const modelFile = path.join(tmp, 'bid-tree.json');
      const fixture = path.join(tmp, 'predictions.json');
      const runIds: string[] = [];
      for (const n of PLAYER_COUNTS) {
        const id = `e2e-${n}p`;
        runIds.push(id);
        run(
          'pnpm',
          [
            'generate-data',
            'run',
            '--run-id',
            id,
            '--preset',
            'argentina-fidepo',
            '--players',
            String(n),
            '--games',
            String(GAMES),
            '--shard-size',
            '10',
            '--record',
            'bids',
            '--strategies',
            Array(n).fill('baseline-v1').join(','),
            '--workers',
            '1',
            '--out',
            ds,
          ],
          REPO,
        );
      }
      const ids = runIds.flatMap((id) => ['--run-id', id]);
      run('uv', ['run', 'bid-model', 'extract', ...ids, '--datasets', ds, '--out', feat], PY);
      run(
        'uv',
        ['run', 'bid-model', 'train', '--features', feat, '--out', model, ...ids, '--smoke'],
        PY,
      );
      run(
        'uv',
        [
          'run',
          'bid-model',
          'export',
          '--model',
          model,
          '--out',
          modelFile,
          '--fixture',
          fixture,
          '--smoke',
        ],
        PY,
      );

      const parsed = parseBidTreeModel(JSON.parse(readFileSync(modelFile, 'utf8')));
      expect(parsed.trained_on.runs).toEqual(runIds);
      const strategy = createTreeBidStrategy(parsed);
      const seats: SeatInfo[] = Array.from({ length: 5 }, (_, i) => ({
        seat: i,
        playerId: `ai-${i}`,
        name: `AI ${i}`,
        kind: 'ai' as const,
      }));
      const start = createGame({
        gameId: 'e2e',
        rules: getPreset('argentina-fidepo'),
        seats,
        seed: 'e2e-play',
      });
      const { state } = runAiLoop(
        start.state,
        seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
      );
      expect(state.phase).toBe('game-over');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }, 120_000);
});
