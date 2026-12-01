import { getPreset } from '@/src/domain/presets';
import type {
  HandState,
  LegalMove,
  PlayerView,
  PlayKnowledge,
  SeatInfo,
  TrickPlay,
} from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { legalPlays } from '@/src/engine/play';
import { createXoshiro128ss } from '@/src/engine/rng';
import { trickWinner } from '@/src/engine/trick';
import { createAiPlayer } from '@/src/players/ai-player';
import { planPlayPolicy } from '@/src/players/policies/plan-play';
import { getStrategy } from '@/src/players/registry';
import { handPoints } from '@/src/score/formulas';
import { runAiLoop } from '@/src/service/ai-loop';
import { recordingStrategy } from './record-decisions';

/**
 * One recorded `plan-play-v1` decision (spec 17 VC-1772). Functions cannot be serialized, so the
 * knowledge is stored as the data it is built from (preset id, trump suit, played tricks) and
 * rebuilt with the same engine wrappers `runAiLoop` uses. `rngWords` seed a xoshiro128** stream.
 */
export interface GoldenDecision {
  presetId: string;
  view: PlayerView;
  moves: LegalMove[];
  trumpSuit: string | null;
  playedTricks: { winner: number; plays: TrickPlay[] }[];
  rngWords: [number, number, number, number];
  expectedMoveId: string;
}

/** Rebuilds `PlayKnowledge` from stored data; mirrors `buildKnowledge` in `src/service/ai-loop.ts`. */
export function knowledgeFor(
  d: Pick<GoldenDecision, 'presetId' | 'trumpSuit' | 'playedTricks'>,
): PlayKnowledge {
  const rules = getPreset(d.presetId);
  const { deck, scoring, play } = rules;
  const trumpSuit = d.trumpSuit;
  return {
    playedTricks: structuredClone(d.playedTricks),
    deck,
    trumpSuit,
    rules: {
      mustFollowSuit: play.mustFollowSuit,
      mustTrumpWhenVoid: play.mustTrumpWhenVoid,
      mustOvertrump: play.mustOvertrump,
      whenCannotOvertrump: play.whenCannotOvertrump,
    },
    legalPlays: (cards, trickPlays) => {
      const probe: HandState = {
        cardsPerPlayer: Math.max(cards.length, 1),
        dealer: 0,
        trumpCard: null,
        trumpCardInDealerHand: false,
        trumpSuit,
        hands: [[...cards]],
        bids: [null],
        tricksWon: [0],
        currentTrick: { leader: trickPlays[0]?.seat ?? 0, plays: [...trickPlays] as TrickPlay[] },
        toAct: 0,
      };
      return legalPlays(probe, 0, rules, deck);
    },
    trickWinner: (plays) => trickWinner(plays, trumpSuit, deck),
    points: (bid, tricks) => handPoints(scoring, bid, tricks),
  };
}

/** Replays one golden decision with the current policy and returns the chosen move id. */
export function replayGolden(d: GoldenDecision): string {
  const rng = createXoshiro128ss(d.rngWords);
  return planPlayPolicy.choose(d.view, d.moves, rng, knowledgeFor(d)).id;
}

/**
 * Regenerates the golden decisions (run once, with the final `ROLLOUT_WORK`): real mid-hand
 * playing decisions with at least two legal moves from all-AI games (`random+plan-play-v1`) of
 * both presets and 3..6 players, every k-th kept so hands and rounds are spread. The expected
 * move comes from the same replay the test runs, after checking that the real knowledge
 * (`runAiLoop`) and the rebuilt one agree.
 */
export function recordGolden(count = 50): GoldenDecision[] {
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
      gameId: `golden-${g}`,
      rules: getPreset(presetId),
      seats,
      seed: `golden-${g}`,
    }).state;
    const game: GoldenDecision[] = [];
    const inner = getStrategy('random+plan-play-v1');
    const strategy = recordingStrategy(inner, ({ view, moves, knowledge }) => {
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
      const real = planPlayPolicy.choose(view, moves, createXoshiro128ss(d.rngWords), knowledge).id;
      d.expectedMoveId = replayGolden(d);
      if (d.expectedMoveId !== real)
        throw new Error('rebuilt knowledge disagrees with real knowledge');
      game.push(d);
    });
    runAiLoop(
      state,
      seats.map((s) => createAiPlayer(s.seat, s.name, strategy)),
    );
    // Every 12th decision of the game, so the sample spans hands and trick positions.
    for (let i = g % 12; i < game.length && out.length < count; i += 12) out.push(game[i]);
  }
  if (out.length < count) throw new Error(`recorded only ${out.length} decisions`);
  return out;
}
