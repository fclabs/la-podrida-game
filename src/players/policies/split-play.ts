import { cardId } from '@/src/domain/cards';
import type { LegalMove } from '@/src/domain/types';
import {
  playCandidateFeatures,
  playInputFromView,
  playStateFeatures,
} from '../features/play-features';
import { predictPlay, type PlayModel } from '../models/play-model';
import type { PlayPolicy } from '../player';
import { UnsupportedDeckError } from '../strategies/baseline';
import { toBidPolicy } from './to-bid';

/*
 * `split-play-v1` and `single-play-v1` (spec 20 FR-2030..FR-2035, BR-2002): a greedy per-card
 * value policy. Every legal card is scored with the regime's model (no trump: `notrump`, else
 * `trump`; the regime is only `knowledge.trumpSuit === null`) and the highest prediction wins,
 * ties to the first legal move. One legal move is returned without evaluating a model; a hand
 * without history falls back to `to-bid-v1`; the rng is never read.
 */

const FRENCH_52_ID = 'french-52';

function createPolicy(name: string, modelFor: (noTrump: boolean) => PlayModel): PlayPolicy {
  return {
    name,
    choose(view, moves, rng, knowledge) {
      if (moves.length === 0) throw new Error(`${name}: no legal move`);
      if (moves.length === 1) return moves[0];
      if (knowledge.playedTricks === null) return toBidPolicy.choose(view, moves, rng, knowledge);
      if (knowledge.deck.id !== FRENCH_52_ID) {
        throw new UnsupportedDeckError(
          `${name}: deck "${knowledge.deck.id}" is not supported, only ${FRENCH_52_ID}`,
        );
      }
      const model = modelFor(knowledge.trumpSuit === null);
      const input = playInputFromView(view, knowledge);
      const state = playStateFeatures(input);
      let best: LegalMove | null = null;
      let bestValue = -Infinity;
      for (const move of moves) {
        if (move.move.type !== 'play') throw new Error(`${name}: not a playing decision`);
        const features = [...state, ...playCandidateFeatures(input, cardId(move.move.card))];
        const value = predictPlay(model, features);
        if (best === null || value > bestValue) {
          best = move;
          bestValue = value;
        }
      }
      return best as LegalMove;
    },
  };
}

/** The `split-play-v1` policy: the `trump` model on hands with a trump suit, `notrump` otherwise. */
export function createSplitPlayPolicy(models: {
  trump: PlayModel;
  notrump: PlayModel;
}): PlayPolicy {
  return createPolicy('split-play-v1', (noTrump) => (noTrump ? models.notrump : models.trump));
}

/** The `single-play-v1` policy: one model for both regimes (report-only evidence, FR-2035). */
export function createSinglePlayPolicy(models: { single: PlayModel }): PlayPolicy {
  return createPolicy('single-play-v1', () => models.single);
}
