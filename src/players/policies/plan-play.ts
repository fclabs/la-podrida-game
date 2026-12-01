import type { Card } from '@/src/domain/cards';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, TrickPlay } from '@/src/domain/types';
import type { PlayPolicy } from '../player';
import { track, type Deal } from '../tracking';
import { chooseToBidCard, toBidPolicy } from './to-bid';

/*
 * `plan-play-v1` (spec 17 FR-1740..1745): Monte-Carlo rollouts. For each legal card and each of K
 * shared samples of the unseen cards, play the card and play out the rest of the hand with every
 * seat (the deciding seat included) following the `to-bid` rule toward its public bid (BR-1705);
 * score the deciding seat's final tricks with `knowledge.points`; pick the best mean.
 *
 * Seat order and bookkeeping (D-008): the deciding seat is next to act, so after its card the
 * seats `me+1, me+2, ...` (mod players) play until the trick has one play per seat. The winner
 * leads the next trick, and every seat plays in order from there. Tricks won so far come from
 * `view.seats[].tricksWon`, remaining cards from `view.seats[].cardCount` / `view.yourHand`.
 */

/** Rollout work per decision: `K = clamp(floor(ROLLOUT_WORK / (L x R)), 8, 128)`. Final since spec 17 Iteration 8 (frozen, BR-1701). */
export const ROLLOUT_WORK = 600;

const MIN_SAMPLES = 8;
const MAX_SAMPLES = 128;

/** Number of samples for `legal` candidate cards and `remaining` cards still to be played (FR-1741). Pure. */
export function rolloutBudget(legal: number, remaining: number): number {
  const k = Math.floor(ROLLOUT_WORK / (legal * remaining));
  return Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, k));
}

/** The per-seat rule used inside rollouts; the real one is `chooseToBidCard` (injectable for tests only). */
export type SeatRule = typeof chooseToBidCard;

/** The result of scoring every legal move (FR-1745). */
export interface CandidateScores {
  scores: { move: LegalMove; mean: number }[];
  samples: Deal[];
}

function sameCard(a: Card, b: Card): boolean {
  return a.suit === b.suit && a.rank === b.rank;
}

function remove(hand: Card[], card: Card): void {
  const i = hand.findIndex((c) => sameCard(c, card));
  if (i < 0) throw new Error('plan-play: simulated card is not in the simulated hand');
  hand.splice(i, 1);
}

/**
 * `scoreCandidates` with an injectable per-seat rule. Test hook (VC-1746): the public policy and
 * `scoreCandidates` always use `chooseToBidCard`. All rng reads happen in `tracker.sample` (FR-1742).
 */
export function scoreCandidatesWith(
  view: PlayerView,
  moves: readonly LegalMove[],
  rng: Rng,
  knowledge: PlayKnowledge,
  rule: SeatRule,
): CandidateScores {
  const me = view.you;
  if (me === null) throw new Error('plan-play: view.you is null');
  const candidates: { move: LegalMove; card: Card }[] = [];
  for (const move of moves) {
    if (move.move.type !== 'play') throw new Error('plan-play: not a playing decision');
    candidates.push({ move, card: move.move.card });
  }
  const n = view.seats.length;
  let remainingCards = 0;
  const bids: number[] = [];
  const tricksSoFar: number[] = [];
  for (const s of view.seats) {
    remainingCards += s.cardCount;
    bids.push(s.bid ?? 0);
    tricksSoFar.push(s.tricksWon);
  }
  const k = rolloutBudget(candidates.length, remainingCards);
  const tracker = track(view, knowledge);
  const samples: Deal[] = [];
  for (let i = 0; i < k; i += 1) samples.push(tracker.sample(rng));

  const { deck, trumpSuit, legalPlays, trickWinner, points } = knowledge;
  const totals = new Array<number>(candidates.length).fill(0);
  const hands: Card[][] = new Array<Card[]>(n);
  const tricks: number[] = new Array<number>(n);

  for (const deal of samples) {
    for (let c = 0; c < candidates.length; c += 1) {
      for (let s = 0; s < n; s += 1) {
        const src = s === me ? view.yourHand : (deal.hands.get(s) as Card[]);
        hands[s] = src.slice();
        tricks[s] = tricksSoFar[s];
      }
      const card = candidates[c].card;
      remove(hands[me], card);
      let plays: TrickPlay[] = [...view.currentTrick, { seat: me, card }];
      let seat = (me + 1) % n;
      for (;;) {
        while (plays.length < n) {
          const hand = hands[seat];
          const legal = legalPlays(hand, plays);
          const chosen = rule(legal, plays, trumpSuit, deck, bids[seat], tricks[seat]);
          remove(hand, chosen);
          plays.push({ seat, card: chosen });
          seat = (seat + 1) % n;
        }
        const winner = trickWinner(plays);
        tricks[winner] += 1;
        if (hands[me].length === 0) break;
        plays = [];
        seat = winner;
      }
      totals[c] += points(bids[me], tricks[me]);
    }
  }
  return {
    scores: candidates.map((cand, c) => ({ move: cand.move, mean: totals[c] / k })),
    samples,
  };
}

/** Scores each legal move by its mean rollout score over K shared samples (FR-1745). */
export function scoreCandidates(
  view: PlayerView,
  moves: readonly LegalMove[],
  rng: Rng,
  knowledge: PlayKnowledge,
): CandidateScores {
  return scoreCandidatesWith(view, moves, rng, knowledge, chooseToBidCard);
}

/** The `plan-play-v1` play policy (FR-1740..1745). */
export const planPlayPolicy: PlayPolicy = {
  name: 'plan-play-v1',
  choose(view, moves, rng, knowledge) {
    if (moves.length === 0) throw new Error('plan-play-v1: no legal move');
    if (moves.length === 1) return moves[0];
    if (knowledge.playedTricks === null) return toBidPolicy.choose(view, moves, rng, knowledge);
    const { scores } = scoreCandidates(view, moves, rng, knowledge);
    let best = scores[0];
    for (const s of scores) if (s.mean > best.mean) best = s;
    return best.move;
  },
};
