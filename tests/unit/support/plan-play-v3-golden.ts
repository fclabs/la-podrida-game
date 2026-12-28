import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createXoshiro128ss } from '@/src/engine/rng';
import { createAiPlayer } from '@/src/players/ai-player';
import { planPlayV3Policy } from '@/src/players/policies/plan-play-v3';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';
import { knowledgeFor, type GoldenDecision } from './plan-play-golden';
import { recordingStrategy } from './record-decisions';

export type { GoldenDecision };

/** Replays one golden decision with `plan-play-v3` and returns the chosen move id. */
export function replayGoldenV3(d: GoldenDecision): string {
  const rng = createXoshiro128ss(d.rngWords);
  return planPlayV3Policy.choose(d.view, d.moves, rng, knowledgeFor(d)).id;
}

/**
 * Regenerates the v3 golden decisions (spec 22 BR-2202): real mid-hand decisions with at least
 * two legal moves from all-AI games of both presets and 3..6 players, at most 7 per game and 29
 * decisions apart, so no single game fills the sample. The games are played with `random+plan-play-v1`, which is cheap; only the kept decisions are decided by
 * `plan-play-v3`, once with the real knowledge and once with the rebuilt one, which must agree.
 * Run once, with the frozen `ROLLOUT_WORK_V3`.
 */
export function recordGoldenV3(count = 50): GoldenDecision[] {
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
      gameId: `golden3-${g}`,
      rules: getPreset(presetId),
      seats,
      seed: `golden3-${g}`,
    }).state;
    // Every 29th decision of the game is kept, so the sample spans hands and trick positions.
    let seen = 0;
    let kept = 0;
    const strategy = recordingStrategy(getStrategy('random+plan-play-v1'), (rec) => {
      const { view, moves, knowledge } = rec;
      if (moves.length < 2 || moves[0].move.type !== 'play' || !knowledge?.playedTricks) return;
      const i = seen++;
      if (i % 29 !== g % 29 || kept >= 7 || out.length >= count) return;
      kept += 1;
      const idx = out.length;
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
      const real = planPlayV3Policy.choose(
        view,
        moves,
        createXoshiro128ss(d.rngWords),
        knowledge,
      ).id;
      d.expectedMoveId = replayGoldenV3(d);
      if (d.expectedMoveId !== real)
        throw new Error('rebuilt knowledge disagrees with real knowledge');
      out.push(d);
    });
    runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
  }
  if (out.length < count) throw new Error(`recorded only ${out.length} decisions`);
  return out;
}
