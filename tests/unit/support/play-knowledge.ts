import { FRENCH_52 } from '@/src/domain/decks';
import type { PlayKnowledge } from '@/src/domain/types';

/**
 * A stub `PlayKnowledge` for tests (spec 17): french-52, no trump, argentina-fidepo-like rules,
 * no history, `legalPlays` returns every card, `trickWinner` returns the first play's seat and
 * `points` is `bid === tricks ? 10 + tricks : 0`. Override any field.
 */
export function makeStubKnowledge(overrides: Partial<PlayKnowledge> = {}): PlayKnowledge {
  return {
    playedTricks: [],
    deck: FRENCH_52,
    trumpSuit: null,
    rules: {
      mustFollowSuit: true,
      mustTrumpWhenVoid: false,
      mustOvertrump: false,
      whenCannotOvertrump: 'any-card',
    },
    legalPlays: (cards) => [...cards],
    trickWinner: (plays) => plays[0].seat,
    points: (bid, tricks) => (bid === tricks ? 10 + tricks : 0),
    ...overrides,
  };
}
