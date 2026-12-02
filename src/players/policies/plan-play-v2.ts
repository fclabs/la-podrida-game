import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, TrickPlay } from '@/src/domain/types';
import type { PlayPolicy } from '../player';
import { EPS, logWeight, POOL_FACTOR, resample, track, type Deal } from '../tracking';
import { chooseRolloutV2Card } from './rollout-v2';
import { toBidPolicy } from './to-bid';

/*
 * `plan-play-v2` (spec 19 FR-1901..1904): Monte-Carlo rollouts like `plan-play-v1`, with three
 * differences: every seat in a rollout (the deciding seat included) plays `rollout-v2`; the K
 * deals are drawn by importance resampling of M = POOL_FACTOR x K tracker proposals; and the
 * budget constant is `ROLLOUT_WORK_V2`.
 *
 * rng order (BR-1902): M `tracker.sample` calls, then the single resampling `rng.int`. Sampled
 * hands and weights live only inside one decision (BR-1903).
 *
 * Seat order and bookkeeping as `plan-play-v1`: the deciding seat is next to act, so after its
 * card the seats `me+1, me+2, ...` (mod players) play until the trick has one play per seat; the
 * winner leads the next trick. Tricks won so far come from `view.seats[].tricksWon`.
 *
 * Structure: `scoreCandidatesWith` samples, then hands the K deals to a separable rollout function
 * (`RolloutV2Fn`, here `rolloutV2Straight`), so the loop can be swapped or optimized without
 * touching the sampling. The straightforward oracle for tests lives in
 * `tests/unit/support/reference-rollout.ts`.
 */

/** Rollout work per decision: `K = clamp(floor(ROLLOUT_WORK_V2 / (L x R)), 8, 128)`. Provisional (spec 19 BR-1905). */
export const ROLLOUT_WORK_V2 = 600;

const MIN_SAMPLES = 8;
const MAX_SAMPLES = 128;

/** Number of resampled deals for `legal` candidates and `remaining` cards still to be played (FR-1904). Pure. */
export function rolloutBudgetV2(legal: number, remaining: number): number {
  const k = Math.floor(ROLLOUT_WORK_V2 / (legal * remaining));
  return Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, k));
}

/** The result of scoring every legal move (same shape as `plan-play-v1`). */
export interface CandidateScores {
  scores: { move: LegalMove; mean: number }[];
  samples: Deal[];
}

/** Per-decision data shared by every rollout. Built once per decision. */
export interface RolloutV2Context {
  /** The deciding seat. */
  me: number;
  /** Seats at the table. */
  players: number;
  /** Public bids by seat (`null` counts as 0). */
  bids: readonly number[];
  /** Tricks won so far by seat. */
  tricksSoFar: readonly number[];
  /** `buildDeck(knowledge.deck, players)`, deck order. */
  deckCards: readonly Card[];
  /** Ids of every card played so far (completed tricks and the current trick). Do not mutate. */
  playedIds: ReadonlySet<string>;
}

/**
 * Scores the candidate cards on the given deals: returns the mean `knowledge.points` of the
 * deciding seat per candidate (same order as `candidates`). Every deal is used for every candidate.
 */
export type RolloutV2Fn = (
  view: PlayerView,
  knowledge: PlayKnowledge,
  deals: readonly Deal[],
  candidates: readonly Card[],
  ctx: RolloutV2Context,
) => number[];

function remove(hand: Card[], card: Card): void {
  const id = cardId(card);
  const i = hand.findIndex((c) => cardId(c) === id);
  if (i < 0) throw new Error('plan-play-v2: simulated card is not in the simulated hand');
  hand.splice(i, 1);
}

/** The straightforward rollout loop (the shape the reference oracle also has). */
export const rolloutV2Straight: RolloutV2Fn = (view, knowledge, deals, candidates, ctx) => {
  const { me, players: n, bids, tricksSoFar, deckCards } = ctx;
  const { deck, trumpSuit, legalPlays, trickWinner, points } = knowledge;
  const totals = new Array<number>(candidates.length).fill(0);
  const hands: Card[][] = new Array<Card[]>(n);
  const tricks: number[] = new Array<number>(n);

  for (const deal of deals) {
    for (let c = 0; c < candidates.length; c += 1) {
      for (let s = 0; s < n; s += 1) {
        const src = s === me ? view.yourHand : (deal.hands.get(s) as Card[]);
        hands[s] = src.slice();
        tricks[s] = tricksSoFar[s];
      }
      const playedIds = new Set(ctx.playedIds);
      const card = candidates[c];
      remove(hands[me], card);
      playedIds.add(cardId(card));
      let plays: TrickPlay[] = [...view.currentTrick, { seat: me, card }];
      let seat = (me + 1) % n;
      for (;;) {
        while (plays.length < n) {
          const hand = hands[seat];
          const legal = legalPlays(hand, plays);
          const chosen = chooseRolloutV2Card({
            legal,
            hand,
            trickPlays: plays,
            trumpSuit,
            deck,
            bid: bids[seat],
            tricksWon: tricks[seat],
            playedIds,
            deckCards,
          });
          remove(hand, chosen);
          playedIds.add(cardId(chosen));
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
  return totals.map((t) => t / deals.length);
};

/**
 * Scores each legal move by its mean rollout score over K importance-resampled deals (FR-1903).
 * `rollout` is injectable so Iteration-5 variants can be compared against the straightforward one.
 */
export function scoreCandidatesWith(
  view: PlayerView,
  moves: readonly LegalMove[],
  rng: Rng,
  knowledge: PlayKnowledge,
  rollout: RolloutV2Fn,
): CandidateScores {
  const me = view.you;
  if (me === null) throw new Error('plan-play-v2: view.you is null');
  const candidates: { move: LegalMove; card: Card }[] = [];
  for (const move of moves) {
    if (move.move.type !== 'play') throw new Error('plan-play-v2: not a playing decision');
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
  const k = rolloutBudgetV2(candidates.length, remainingCards);
  const tracker = track(view, knowledge);

  // M proposals, weighted by the plays already seen, resampled to K (spec 19 §7.2).
  const pool: Deal[] = [];
  for (let i = 0; i < POOL_FACTOR * k; i += 1) pool.push(tracker.sample(rng));
  const logWeights = pool.map((deal) => logWeight(deal, view, knowledge, EPS));
  const samples = resample(pool, logWeights, k, rng).deals;

  const playedIds = new Set<string>();
  for (const trick of knowledge.playedTricks ?? []) {
    for (const p of trick.plays) playedIds.add(cardId(p.card));
  }
  for (const p of view.currentTrick) playedIds.add(cardId(p.card));
  const ctx: RolloutV2Context = {
    me,
    players: n,
    bids,
    tricksSoFar,
    deckCards: buildDeck(knowledge.deck, n),
    playedIds,
  };
  const means = rollout(
    view,
    knowledge,
    samples,
    candidates.map((c) => c.card),
    ctx,
  );
  return { scores: candidates.map((cand, c) => ({ move: cand.move, mean: means[c] })), samples };
}

/** Scores each legal move by its mean rollout score over K resampled deals (FR-1903). */
export function scoreCandidates(
  view: PlayerView,
  moves: readonly LegalMove[],
  rng: Rng,
  knowledge: PlayKnowledge,
): CandidateScores {
  return scoreCandidatesWith(view, moves, rng, knowledge, rolloutV2Straight);
}

/** The `plan-play-v2` play policy (FR-1901..1904). */
export const planPlayV2Policy: PlayPolicy = {
  name: 'plan-play-v2',
  choose(view, moves, rng, knowledge) {
    if (moves.length === 0) throw new Error('plan-play-v2: no legal move');
    if (moves.length === 1) return moves[0];
    if (knowledge.playedTricks === null) return toBidPolicy.choose(view, moves, rng, knowledge);
    const { scores } = scoreCandidates(view, moves, rng, knowledge);
    let best = scores[0];
    for (const s of scores) if (s.mean > best.mean) best = s;
    return best.move;
  },
};
