// Seeded all-AI simulation of the spain-ludoteka preset, every valid player count (spec 04 FR-413 to
// FR-417; VC-411). Tests are named "spain-ludoteka <players>p seed <i>"; see `./harness`.
import { expect, it } from 'vitest';
import { defineSimTests, playSimGame, simSeed } from './harness';

defineSimTests('spain-ludoteka');

// Spec 22 VC-2209: `plan-play-v3` on the spanish-40 deck. One game per count only; it is not in
// `compositeStrategies` because of its cost (spec 22 NFR-2204).
for (const players of [3, 6]) {
  const strategy = 'random+plan-play-v3';
  it(`spain-ludoteka ${players}p ${strategy} seed 0`, () => {
    const game = playSimGame(
      'spain-ludoteka',
      players,
      simSeed('spain-ludoteka', players, 0, strategy),
      { check: true, strategy },
    );
    expect(game.final.phase).toBe('game-over');
  }, 300_000);
}
