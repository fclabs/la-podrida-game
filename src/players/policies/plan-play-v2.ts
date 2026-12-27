import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, TrickPlay } from '@/src/domain/types';
import type { PlayPolicy } from '../player';
import { EPS, makeWeigher, POOL_FACTOR, resample, track, type Deal } from '../tracking';
import {
  buildFastTables,
  chooseRolloutV2Card,
  FastChooser,
  fastIndexOf,
  type RolloutV2Context as RuleContext,
} from './rollout-v2';
import { chooseToBidCard, toBidPolicy } from './to-bid';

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

/** The seat rule used in rollouts and in the likelihood. */
export type SeatRule = (ctx: RuleContext) => Card;

/** `to-bid-v1`'s card choice as a seat rule (the `rules` ablation). */
export const toBidRule: SeatRule = (c) =>
  chooseToBidCard(c.legal, c.trickPlays, c.trumpSuit, c.deck, c.bid, c.tricksWon);

/** The straightforward rollout loop (the shape the reference oracle also has), for a seat rule. */
export function makeRolloutStraight(rule: SeatRule): RolloutV2Fn {
  return (view, knowledge, deals, candidates, ctx) =>
    rolloutStraight(view, knowledge, deals, candidates, ctx, rule);
}

function rolloutStraight(
  view: PlayerView,
  knowledge: PlayKnowledge,
  deals: readonly Deal[],
  candidates: readonly Card[],
  ctx: RolloutV2Context,
  rule: SeatRule,
): number[] {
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
          const chosen = rule({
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
}

/**
 * The optimized rollout loop: the same simulation as `makeRolloutStraight(rule)` on card indices
 * (hands as int arrays, a played-card bitmap, inline legal-card and trick-winner logic, a
 * points-by-tricks table). `mode` selects the seat rule built into the loop: `'v2'` is
 * `chooseRolloutV2Card`, `'to-bid'` is `to-bid-v1`'s rule. Tests pin it to the straightforward loop.
 */
export function makeRolloutFast(mode: 'v2' | 'to-bid'): RolloutV2Fn {
  return (view, knowledge, deals, candidates, ctx) => {
    const { me, players: n, bids, tricksSoFar, deckCards } = ctx;
    const tables = buildFastTables(knowledge.deck, knowledge.trumpSuit, deckCards);
    const { suit, pos, trump } = tables;
    const chooser = new FastChooser(tables, knowledge, mode);
    const size = tables.size;

    const basePlayed = new Uint8Array(size);
    for (let i = 0; i < size; i += 1) {
      if (ctx.playedIds.has(cardId(deckCards[i]))) basePlayed[i] = 1;
    }
    const played = new Uint8Array(size);
    const baseHands: Int32Array[] = [];
    const baseN = new Int32Array(n);
    const hands: Int32Array[] = [];
    const handN = new Int32Array(n);
    for (let s = 0; s < n; s += 1) {
      baseHands.push(new Int32Array(size));
      hands.push(new Int32Array(size));
    }
    const tricks = new Int32Array(n);
    const tpCard = new Int32Array(n);
    const tpSeat = new Int32Array(n);
    const candIdx = candidates.map((c) => fastIndexOf(tables, c));
    const trickStart: { seat: number; card: number }[] = view.currentTrick.map((p) => ({
      seat: p.seat,
      card: fastIndexOf(tables, p.card),
    }));
    const pointsAt: number[] = [];
    const myBid = bids[me];
    const pointsFor = (t: number): number => {
      let v = pointsAt[t];
      if (v === undefined) {
        v = knowledge.points(myBid, t);
        pointsAt[t] = v;
      }
      return v;
    };

    const fill = (dst: Int32Array, cards: readonly Card[]): number => {
      for (let i = 0; i < cards.length; i += 1) dst[i] = fastIndexOf(tables, cards[i]);
      return cards.length;
    };

    const totals = new Array<number>(candidates.length).fill(0);
    for (const deal of deals) {
      for (let s = 0; s < n; s += 1) {
        const src = s === me ? view.yourHand : (deal.hands.get(s) as Card[]);
        baseN[s] = fill(baseHands[s], src);
      }
      for (let c = 0; c < candidates.length; c += 1) {
        for (let s = 0; s < n; s += 1) {
          hands[s].set(baseHands[s]);
          handN[s] = baseN[s];
          tricks[s] = tricksSoFar[s];
        }
        played.set(basePlayed);
        const card = candIdx[c];
        removeIndex(hands[me], handN, me, card);
        played[card] = 1;
        let nTp = 0;
        for (const p of trickStart) {
          tpCard[nTp] = p.card;
          tpSeat[nTp] = p.seat;
          nTp += 1;
        }
        tpCard[nTp] = card;
        tpSeat[nTp] = me;
        nTp += 1;
        let seat = (me + 1) % n;
        for (;;) {
          while (nTp < n) {
            const chosen = chooser.choose(
              hands[seat],
              handN[seat],
              tpCard,
              tpSeat,
              nTp,
              bids[seat],
              tricks[seat],
              played,
            );
            removeIndex(hands[seat], handN, seat, chosen);
            played[chosen] = 1;
            tpCard[nTp] = chosen;
            tpSeat[nTp] = seat;
            nTp += 1;
            seat = (seat + 1) % n;
          }
          // trick winner: highest trump, else highest card of the led suit
          const led = suit[tpCard[0]];
          let best = 0;
          for (let i = 1; i < nTp; i += 1) {
            const cc = tpCard[i];
            const bc = tpCard[best];
            const bestIsTrump = trump >= 0 && suit[bc] === trump;
            if (trump >= 0 && suit[cc] === trump) {
              if (!bestIsTrump || pos[cc] < pos[bc]) best = i;
            } else if (!bestIsTrump && suit[cc] === led && pos[cc] < pos[bc]) {
              best = i;
            }
          }
          const winner = tpSeat[best];
          tricks[winner] += 1;
          if (handN[me] === 0) break;
          nTp = 0;
          seat = winner;
        }
        totals[c] += pointsFor(tricks[me]);
      }
    }
    return totals.map((t) => t / deals.length);
  };
}

/** Removes card `card` from `hand[0..handN[seat])`, keeping the order of the others. */
function removeIndex(hand: Int32Array, handN: Int32Array, seat: number, card: number): void {
  const len = handN[seat];
  let i = 0;
  while (i < len && hand[i] !== card) i += 1;
  if (i === len) throw new Error('plan-play-v2: simulated card is not in the simulated hand');
  for (; i < len - 1; i += 1) hand[i] = hand[i + 1];
  handN[seat] = len - 1;
}

/** The optimized rollout loop with `rollout-v2` at every seat (the one the policy uses). */
export const rolloutV2Fast: RolloutV2Fn = makeRolloutFast('v2');

/** The straightforward rollout loop with `rollout-v2` at every seat. */
export const rolloutV2Straight: RolloutV2Fn = makeRolloutStraight(chooseRolloutV2Card);

/** Experiment switches of `plan-play-v2` (spec 19 FR-1908). Not registered names. */
export interface PlanPlayV2Options {
  /** `'v2'` (default): `rollout-v2` in rollouts and likelihood; `'to-bid'`: `to-bid-v1`'s rule in both. */
  rules?: 'v2' | 'to-bid';
  /** `false`: draw exactly K proposals from the tracker (no pool, no weights, no resampling rng call). */
  weights?: boolean;
  /** Receives the effective sample size of each weighted decision (the `ess` `resample` returns). */
  onEss?: (ess: number) => void;
}

/**
 * Scores each legal move by its mean rollout score over K importance-resampled deals (FR-1903).
 * `rollout` is injectable so the optimized loop can be compared against the straightforward one.
 */
export function scoreCandidatesWith(
  view: PlayerView,
  moves: readonly LegalMove[],
  rng: Rng,
  knowledge: PlayKnowledge,
  rollout: RolloutV2Fn,
  options: Pick<PlanPlayV2Options, 'weights' | 'onEss'> & {
    rule?: SeatRule | 'to-bid';
    /** Number of deals for `(legal, remaining)`; default `rolloutBudgetV2` (`plan-play-v3` passes its own). */
    budget?: (legal: number, remaining: number) => number;
  } = {},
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
  const k = (options.budget ?? rolloutBudgetV2)(candidates.length, remainingCards);
  const tracker = track(view, knowledge);

  // M proposals, weighted by the plays already seen, resampled to K (spec 19 §7.2).
  let samples: Deal[];
  if (options.weights === false) {
    samples = [];
    for (let i = 0; i < k; i += 1) samples.push(tracker.sample(rng));
  } else {
    const pool: Deal[] = [];
    for (let i = 0; i < POOL_FACTOR * k; i += 1) pool.push(tracker.sample(rng));
    const weigh = makeWeigher(view, knowledge, EPS, options.rule);
    const logWeights = pool.map((deal) => weigh(deal));
    const resampled = resample(pool, logWeights, k, rng);
    options.onEss?.(resampled.ess);
    samples = resampled.deals;
  }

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
  return scoreCandidatesWith(view, moves, rng, knowledge, rolloutV2Fast);
}

function makePolicy(
  name: string,
  score: (
    view: PlayerView,
    moves: readonly LegalMove[],
    rng: Rng,
    knowledge: PlayKnowledge,
  ) => CandidateScores,
): PlayPolicy {
  return {
    name,
    choose(view, moves, rng, knowledge) {
      if (moves.length === 0) throw new Error('plan-play-v2: no legal move');
      if (moves.length === 1) return moves[0];
      if (knowledge.playedTricks === null) return toBidPolicy.choose(view, moves, rng, knowledge);
      const { scores } = score(view, moves, rng, knowledge);
      let best = scores[0];
      for (const s of scores) if (s.mean > best.mean) best = s;
      return best.move;
    },
  };
}

/**
 * A `plan-play-v2` policy with optional experiment switches (FR-1908). With no options it is the
 * full policy. Ablated policies are never registered; `onEss` is a measurement hook only.
 */
export function createPlanPlayV2Policy(options: PlanPlayV2Options = {}): PlayPolicy {
  const toBid = options.rules === 'to-bid';
  const rollout = makeRolloutFast(toBid ? 'to-bid' : 'v2');
  return makePolicy('plan-play-v2', (view, moves, rng, knowledge) =>
    scoreCandidatesWith(view, moves, rng, knowledge, rollout, {
      // the default rule is built into the weigher; only the ablation passes its own
      rule: toBid ? 'to-bid' : undefined,
      weights: options.weights,
      onEss: options.onEss,
    }),
  );
}

/** The `plan-play-v2` play policy (FR-1901..1904). */
export const planPlayV2Policy: PlayPolicy = makePolicy('plan-play-v2', scoreCandidates);
