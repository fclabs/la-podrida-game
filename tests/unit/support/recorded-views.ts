import { getPreset } from '@/src/domain/presets';
import type { PlayerView, PlayKnowledge, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { randomStrategy } from '@/src/players/strategies/random';
import { runAiLoop } from '@/src/service/ai-loop';
import { recordingStrategy } from './record-decisions';

/** A mid-hand playing decision recorded from a real game: the seat's view and its knowledge. */
export interface RecordedView {
  view: PlayerView;
  knowledge: PlayKnowledge;
}

/**
 * Plays all-AI `argentina-fidepo` games with random seats (seeds `<seed>-0`, `<seed>-1`, ...,
 * player counts cycling 3..6) and returns the playing decisions with a non-empty `playedTricks`,
 * thinned to about `count` views spread over the games. Real views and real knowledge, so tests
 * can run the tracker on states the engine produced.
 */
export function recordMidHandViews(count: number, seed = 'tracker'): RecordedView[] {
  const out: RecordedView[] = [];
  for (let g = 0; out.length < count && g < count * 4; g += 1) {
    const players = 3 + (g % 4);
    const seats: SeatInfo[] = Array.from({ length: players }, (_, i) => ({
      seat: i,
      playerId: `p-${i}`,
      name: `P ${i}`,
      kind: 'ai' as const,
    }));
    const state = createGame({
      gameId: `rv-${g}`,
      rules: getPreset('argentina-fidepo'),
      seats,
      seed: `${seed}-${g}`,
    }).state;
    const game: RecordedView[] = [];
    const strategy = recordingStrategy(randomStrategy, ({ view, moves, knowledge }) => {
      const playing = moves[0]?.move.type === 'play';
      if (playing && knowledge?.playedTricks && knowledge.playedTricks.length > 0) {
        game.push({ view, knowledge });
      }
    });
    runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
    // Keep a spread of this game's decisions (every 7th) so the sample covers many hands.
    for (let i = 0; i < game.length && out.length < count; i += 7) out.push(game[i]);
  }
  return out;
}
