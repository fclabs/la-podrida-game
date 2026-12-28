// Human move time of a 6-player `argentina-fidepo` game with `plan-play-v3` AI seats
// (spec 22 NFR-2202), measured in process through `GameService` over the file store.
//
//   pnpm tsx scripts/measure-move-time.ts [--games <1-1000, default 20>]
//
// The human seat is driven by `tree-bid-v5-hybrid+to-bid-v1`. The bytes the service reads as random
// for game i are derived from `tune-h2h-<i>`, so a repeated run plays the same games. Only
// `submitMove` is timed. Figures go to stdout, each game's final scores to stderr. Run on an idle
// machine, one process at a time. Exit 0 = measured, 1 = failed, 2 = usage error.
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView } from '@/src/domain/types';
import { cardId } from '@/src/domain/cards';
import { deriveRng } from '@/src/engine/rng';
import { ROLLOUT_WORK_V3 } from '@/src/players/policies/plan-play-v3';
import { chooseToBidCard } from '@/src/players/policies/to-bid';
import { getStrategy } from '@/src/players/registry';
import { GameService } from '@/src/service/game-service';
import { GameStateManager } from '@/src/state/game-state-manager';
import { StatsManager } from '@/src/state/stats-manager';
import { FileObjectStore } from '@/src/storage/file-store';
import { UsageError, parseStrict } from './lib/args';
import { percentile } from './lib/stats';

const AI_STRATEGY = 'tree-bid-v5-hybrid+plan-play-v3';
const HUMAN_BID_STRATEGY = 'tree-bid-v5-hybrid';
const PRESET_ID = 'argentina-fidepo';
const AI_COUNT = 5;
const DEFAULT_GAMES = 20;

/** A deterministic `randomBytes`: SHA-256 of `<label>:<call>:<block>`, cut to `n` bytes. */
function seededBytes(label: string): (n: number) => Uint8Array {
  let call = 0;
  return (n) => {
    const blocks: Buffer[] = [];
    for (let block = 0; block * 32 < n; block++) {
      blocks.push(createHash('sha256').update(`${label}:${call}:${block}`).digest());
    }
    call++;
    return new Uint8Array(Buffer.concat(blocks).subarray(0, n));
  };
}

/** The simulated human's move: the bid model's bid, or the `to-bid-v1` card. */
function humanMove(view: PlayerView, moves: LegalMove[], label: string): LegalMove {
  if (moves.length === 0) throw new Error(`no legal move for the human (${label})`);
  if (moves[0].move.type === 'bid') {
    return getStrategy(HUMAN_BID_STRATEGY).choose(view, moves, deriveRng(label, 'human'));
  }
  const me = view.you === null ? undefined : view.seats[view.you];
  const chosen = chooseToBidCard(
    moves.flatMap((m) => (m.move.type === 'play' ? [m.move.card] : [])),
    view.currentTrick,
    view.trumpCard === null ? null : view.trumpCard.suit,
    getPreset(PRESET_ID).deck,
    me?.bid ?? 0,
    me?.tricksWon ?? 0,
  );
  const found = moves.find((m) => m.move.type === 'play' && cardId(m.move.card) === cardId(chosen));
  if (found === undefined) throw new Error(`chosen card not among the moves (${label})`);
  return found;
}

/** Plays game `index` to the end; appends each `submitMove` time (ms) to `samples`. */
async function playGame(root: string, index: number, samples: number[]): Promise<PlayerView> {
  const label = `tune-h2h-${index}`;
  const store = new FileObjectStore(root);
  const service = new GameService({
    state: new GameStateManager(store),
    stats: new StatsManager(store),
    randomBytes: seededBytes(label),
    aiStrategy: AI_STRATEGY,
  });
  const created = await service.createGame({
    humanName: 'Ana',
    aiCount: AI_COUNT,
    rulesPreset: PRESET_ID,
  });
  let { update } = created;
  while (update.view.phase !== 'game-over') {
    const move = humanMove(update.view, update.legalMoves, label);
    const request = {
      version: update.version,
      moveId: move.id,
      clientRequestId: `${label}-${update.version}`,
    };
    const start = performance.now();
    update = await service.submitMove(created.gameId, created.seatToken, request);
    samples.push(performance.now() - start);
  }
  return update.view;
}

async function main(args: readonly string[]): Promise<void> {
  const { games } = parseStrict(args, {
    games: { type: 'integer', min: 1, max: 1000, default: DEFAULT_GAMES },
  });
  const root = await mkdtemp(path.join(tmpdir(), 'move-time-'));
  const samples: number[] = [];
  try {
    for (let i = 0; i < games; i++) {
      const view = await playGame(root, i, samples);
      const scores = [...(view.finalRanking ?? [])]
        .sort((a, b) => a.seat - b.seat)
        .map((r) => r.total);
      process.stderr.write(`game ${i}: final scores ${scores.join(' ')}\n`);
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
  samples.sort((a, b) => a - b);
  const ms = (p: number) => percentile(samples, p).toFixed(1);
  process.stdout.write(
    [
      `games: ${games}`,
      `samples: ${samples.length}`,
      `p50 ms: ${ms(50)}`,
      `p95 ms: ${ms(95)}`,
      `max ms: ${ms(100)}`,
      `ROLLOUT_WORK_V3: ${ROLLOUT_WORK_V3}`,
      `node: ${process.version}`,
    ].join('\n') + '\n',
  );
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    process.stderr.write(`measure-move-time: ${message}\n`);
    process.exitCode = error instanceof UsageError ? 2 : 1;
  });
}
