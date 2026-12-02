import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createXoshiro128ss } from '@/src/engine/rng';
import { createAiPlayer } from '@/src/players/ai-player';
import { planPlayV2Policy } from '@/src/players/policies/plan-play-v2';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';
import { knowledgeFor, type GoldenDecision } from './plan-play-golden';
import { recordingStrategy } from './record-decisions';

export type { GoldenDecision };

/** Replays one golden decision with `plan-play-v2` and returns the chosen move id. */
export function replayGoldenV2(d: GoldenDecision): string {
  const rng = createXoshiro128ss(d.rngWords);
  return planPlayV2Policy.choose(d.view, d.moves, rng, knowledgeFor(d)).id;
}

/**
 * Regenerates the v2 golden decisions (spec 19 BR-1901): real mid-hand decisions with at least
 * two legal moves from all-AI `random+plan-play-v2` games, every 12th kept. Run once, with the
 * final `ROLLOUT_WORK_V2`; the fixture stores `rolloutWorkV2` so a constant change is detected.
 */
export function recordGoldenV2(count = 50): GoldenDecision[] {
  const out: GoldenDecision[] = [];
  const presets = ['argentina-fidepo', 'spain-ludoteka'];
  for (let g = 0; out.length < count && g < 200; g += 1) {
    const presetId = presets[g % 2];
    const players = 3 + (Math.floor(g / 2) % 4);
    const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
      seat: i,
      playerId: `p-${i}`,
      name: `P ${i}`,
      kind: 'ai' as const,
    }));
    const state = createGame({
      gameId: `golden2-${g}`,
      rules: getPreset(presetId),
      seats,
      seed: `golden2-${g}`,
    }).state;
    const game: GoldenDecision[] = [];
    const strategy = recordingStrategy(getStrategy('random+plan-play-v2'), (rec) => {
      const { view, moves, knowledge } = rec;
      if (moves.length < 2 || moves[0].move.type !== 'play' || !knowledge?.playedTricks) return;
      const idx = out.length + game.length;
      const d: GoldenDecision = {
        presetId,
        view: structuredClone(view),
        moves: structuredClone(moves),
        trumpSuit: knowledge.trumpSuit,
        playedTricks: structuredClone(knowledge.playedTricks),
        rngWords: [
          0x9e3779b9 + idx,
          0x85ebca6b ^ (idx * 7919),
          0xc2b2ae35 + idx * 31,
          0x27d4eb2f ^ idx,
        ],
        expectedMoveId: '',
      };
      d.expectedMoveId = replayGoldenV2(d);
      game.push(d);
    });
    runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
    for (let i = g % 12; i < game.length && out.length < count; i += 12) out.push(game[i]);
  }
  if (out.length < count) throw new Error(`recorded only ${out.length} decisions`);
  return out;
}
