// The registered tree-bid-v1 with the committed model (spec 15 FR-1505, VC-1507, VC-1556,
// VC-1557, NFR-1503). The 1,000-game suites run per player count; the timing benchmark runs
// only with BID_MODEL_BENCH=1 (it needs a quiet machine).
import { statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { checkInvariants } from '@/src/engine/invariants';
import { createAiPlayer } from '@/src/players/ai-player';
import { STRATEGY_NAMES, createPlayers, getStrategy } from '@/src/players/registry';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { createLedger } from '@/tests/sim/ledger';

const MODEL_PATH = 'src/players/models/bid-tree-v1.json';

function seatsOf(n: number, strategy?: string): SeatInfo[] {
  return Array.from({ length: n }, (_, i) => ({
    seat: i,
    playerId: `ai-${i}`,
    name: `AI ${i}`,
    kind: 'ai' as const,
    ...(strategy === undefined ? {} : { strategy }),
  }));
}

describe('VC-1507 registry', () => {
  it('STRATEGY_NAMES is the FR-1505 list and random is unchanged', () => {
    expect(STRATEGY_NAMES).toEqual([
      'random',
      'baseline-v1',
      'baseline-v1-tobid',
      'tree-bid-v1',
      'tree-bid-v1-explore',
      'tree-bid-v2',
      'tree-bid-v2-explore',
      'tree-bid-v3',
      'tree-bid-v3-explore',
      'tree-bid-v4',
      'tree-bid-v5',
      'tree-bid-v5-hybrid',
    ]);
    expect(getStrategy('random')).toBe(randomStrategy);
    expect(getStrategy('tree-bid-v1').name).toBe('tree-bid-v1');
  });
});

describe('VC-1556 1,000 seeded games per player count with five tree-bid-v1 seats', () => {
  for (const n of [3, 4, 5, 6]) {
    it(`${n} players: all end in game-over, cards conserved, no illegal move`, () => {
      const seats = seatsOf(n, 'tree-bid-v1');
      for (let i = 0; i < 1000; i++) {
        const seed = `vc1556-${n}-${i}`;
        const start = createGame({
          gameId: 'sim',
          rules: getPreset('argentina-fidepo'),
          seats,
          seed,
        });
        const ledger = createLedger();
        ledger.openHand(start.state);
        const result = runAiLoop(start.state, createPlayers(seats), {
          onTransition: (_prev, transition) => {
            ledger.onTransition(transition);
          },
        });
        const problems = checkInvariants(result.state);
        if (problems.length > 0) throw new Error(`${seed}: ${problems.join('; ')}`);
        expect(result.state.phase).toBe('game-over');
      }
    }, 300_000);
  }
});

describe('NFR-1503 model size', () => {
  it('the model file is at most 600 KB', () => {
    expect(statSync(MODEL_PATH).size).toBeLessThanOrEqual(600 * 1024);
  });
});

describe.skipIf(process.env.BID_MODEL_BENCH !== '1')(
  'VC-1557 benchmark (BID_MODEL_BENCH=1)',
  () => {
    it('mean bid time <= 0.2 ms over 100,000 recorded views', () => {
      const treeBid = getStrategy('tree-bid-v1');
      const views: { view: PlayerView; moves: LegalMove[] }[] = [];
      const recorder = {
        name: 'rec',
        choose(view: PlayerView, moves: LegalMove[], rng: Rng) {
          if (moves[0].move.type === 'bid' && views.length < 100_000) views.push({ view, moves });
          return treeBid.choose(view, moves, rng);
        },
      };
      for (let i = 0; views.length < 100_000; i++) {
        const seats = seatsOf(5);
        const start = createGame({
          gameId: 'bench',
          rules: getPreset('argentina-fidepo'),
          seats,
          seed: `bench-${i}`,
        });
        runAiLoop(
          start.state,
          seats.map((s) => createAiPlayer(s.seat, s.name, recorder)),
        );
      }
      expect(views).toHaveLength(100_000);
      const rng: Rng = { int: () => 0, shuffle: <T>(x: readonly T[]) => [...x] };
      for (const { view, moves } of views.slice(0, 2000)) treeBid.choose(view, moves, rng); // warm-up
      const start = performance.now();
      for (const { view, moves } of views) treeBid.choose(view, moves, rng);
      const meanMs = (performance.now() - start) / views.length;
      console.log(`BENCH mean bid time ${meanMs.toFixed(5)} ms over ${views.length} views`);
      expect(meanMs).toBeLessThanOrEqual(0.2);
    }, 300_000);

    it('1,000 5-player games with tree-bid-v1 seats take <= 1.3x the time with random seats', () => {
      const play = (strategy: string): number => {
        const seats = seatsOf(5, strategy);
        const t0 = performance.now();
        for (let i = 0; i < 1000; i++) {
          const start = createGame({
            gameId: 'sim',
            rules: getPreset('argentina-fidepo'),
            seats,
            seed: `sim-${i}`,
          });
          runAiLoop(start.state, createPlayers(seats));
        }
        return performance.now() - t0;
      };
      play('random'); // warm-up
      play('tree-bid-v1');
      const random = play('random');
      const tree = play('tree-bid-v1');
      console.log(
        `BENCH random ${random.toFixed(0)} ms, tree-bid-v1 ${tree.toFixed(0)} ms, ratio ${(tree / random).toFixed(3)}`,
      );
      expect(tree / random).toBeLessThanOrEqual(1.3);
    }, 600_000);
  },
);
