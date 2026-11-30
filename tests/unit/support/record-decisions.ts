import type { LegalMove, PlayerView, PlayKnowledge, Rng } from '@/src/domain/types';
import type { AIStrategy } from '@/src/players/player';

/** One AI decision as the strategy saw it, with the move it returned. */
export interface RecordedDecision {
  view: PlayerView;
  moves: LegalMove[];
  knowledge: PlayKnowledge | undefined;
  chosen: LegalMove;
}

/**
 * Wraps `inner` so every `choose` call is reported to `onDecision` (spec 17 tests). The wrapper
 * keeps the inner strategy's name and returns its move unchanged.
 */
export function recordingStrategy(
  inner: AIStrategy,
  onDecision: (decision: RecordedDecision, rng: Rng) => void,
): AIStrategy {
  return {
    name: inner.name,
    choose(view, moves, rng, knowledge) {
      const chosen = inner.choose(view, moves, rng, knowledge);
      onDecision({ view, moves, knowledge, chosen }, rng);
      return chosen;
    },
  };
}
