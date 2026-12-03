import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { PlayerView, PlayKnowledge, Rng, TrickPlay } from '@/src/domain/types';
import {
  buildFastTables,
  chooseRolloutV2Card,
  FastChooser,
  fastIndexOf,
  type RolloutV2Context,
} from '@/src/players/policies/rollout-v2';
import type { Deal } from './sample';

/*
 * Importance weights and systematic resampling of the tracker's proposals (spec 19 §7.2, FR-1902).
 * A proposal is weighted by the likelihood of the opponent plays already seen, if every opponent
 * followed `rollout-v2` with noise `eps`. Pure; `logWeight` reads no rng, `resample` reads exactly one.
 *
 * NOTE: `Deal.hands` holds each opponent's CURRENT full hand (its known cards included), i.e. the
 * cards it still has now. The hand a seat had at an earlier observed play is rebuilt here by adding
 * back the cards it played from that trick on. The deciding seat (`view.you`) is not in the deal
 * and its plays are skipped.
 */

/** Noise of the opponent model: probability mass spread uniformly over the legal cards (BR-1905). */
export const EPS = 0.15;

/** Proposals drawn from the tracker per resampled deal: `M = POOL_FACTOR * K` (FR-1902). */
export const POOL_FACTOR = 4;

/** One observed play: trick index, position in the trick, seat, card. */
interface Observed {
  t: number;
  p: number;
  seat: number;
  card: Card;
}

/**
 * Natural log of the weight of `deal`: the sum over every observed opponent play of
 * `ln((1 - eps) * [card == c*] + eps / |legal|)`, with `c*` the card `rollout-v2` chooses from the
 * seat's reconstructed hand. Needs `knowledge.playedTricks`, `view.currentTrick` (the current trick
 * is index `playedTricks.length`) and `view.seats[].bid` (`null` counts as 0). With no observed
 * opponent play the result is 0. A `null` `playedTricks` is treated as no completed tricks.
 * `rule` is the seat rule the likelihood assumes (default `chooseRolloutV2Card`; the `rules`
 * ablation of `plan-play-v2` passes a `to-bid-v1` rule).
 */
export function logWeight(
  deal: Deal,
  view: PlayerView,
  knowledge: PlayKnowledge,
  eps: number,
  rule: (ctx: RolloutV2Context) => Card = chooseRolloutV2Card,
): number {
  return rule === chooseRolloutV2Card
    ? makeWeigher(view, knowledge, eps)(deal)
    : logWeightGeneric(deal, view, knowledge, eps, rule);
}

/** The straightforward (object-based) implementation; the reference for the fast weigher. */
export function logWeightGeneric(
  deal: Deal,
  view: PlayerView,
  knowledge: PlayKnowledge,
  eps: number,
  rule: (ctx: RolloutV2Context) => Card,
): number {
  const completed = knowledge.playedTricks ?? [];
  const tricks: TrickPlay[][] = [...completed.map((tr) => tr.plays), view.currentTrick];
  const observed: Observed[] = [];
  tricks.forEach((plays, t) => {
    plays.forEach((play, p) => {
      if (play.seat !== view.you) observed.push({ t, p, seat: play.seat, card: play.card });
    });
  });
  if (observed.length === 0) return 0;

  const players = view.seats.length;
  const deckCards = buildDeck(knowledge.deck, players);

  // tricksWon[t][seat] = tricks among 0..t-1 won by seat.
  const wins: number[][] = [];
  const running = new Array<number>(players).fill(0);
  for (let t = 0; t < tricks.length; t += 1) {
    wins.push([...running]);
    if (t < completed.length) running[completed[t].winner] += 1;
  }

  let total = 0;
  for (const { t, p, seat, card } of observed) {
    const hand: Card[] = [...(deal.hands.get(seat) ?? [])];
    for (let u = t; u < tricks.length; u += 1) {
      for (const play of tricks[u]) if (play.seat === seat) hand.push(play.card);
    }
    const playsBefore = tricks[t].slice(0, p);
    const playedIds = new Set<string>();
    for (let u = 0; u < t; u += 1) for (const play of tricks[u]) playedIds.add(cardId(play.card));
    for (const play of playsBefore) playedIds.add(cardId(play.card));
    const legal = knowledge.legalPlays(hand, playsBefore);
    const best = rule({
      legal,
      hand,
      trickPlays: playsBefore,
      trumpSuit: knowledge.trumpSuit,
      deck: knowledge.deck,
      bid: view.seats[seat]?.bid ?? 0,
      tricksWon: wins[t][seat],
      playedIds,
      deckCards,
    });
    const hit = cardId(best) === cardId(card) ? 1 : 0;
    total += Math.log((1 - eps) * hit + eps / legal.length);
  }
  return total;
}

/**
 * Systematic resampling of `k` of the proposals. Weights are `exp(logw - max)` normalized to sum 1;
 * one `rng.int(0, 2**30 - 1)` gives `u = int / 2**30`; point `i` is `(u + i) / k` and selects the
 * first proposal (generation order) whose cumulative weight is >= the point (the last index
 * absorbs float rounding). Returns the selected deals in point order (duplicates allowed) and the
 * effective sample size `(sum w)^2 / sum w^2` of the normalized pool (in [1, proposals.length]).
 */
export function resample(
  proposals: readonly Deal[],
  logWeights: readonly number[],
  k: number,
  rng: Rng,
): { deals: Deal[]; ess: number } {
  const n = proposals.length;
  const max = Math.max(...logWeights);
  const raw = logWeights.map((lw) => Math.exp(lw - max));
  const sum = raw.reduce((a, b) => a + b, 0);
  const w = raw.map((x) => x / sum);
  const sumW = w.reduce((a, b) => a + b, 0);
  const sumW2 = w.reduce((a, b) => a + b * b, 0);
  const ess = (sumW * sumW) / sumW2;

  const u = rng.int(0, 2 ** 30 - 1) / 2 ** 30;
  const deals: Deal[] = [];
  let index = 0;
  let cumulative = w[0];
  for (let i = 0; i < k; i += 1) {
    const point = (u + i) / k;
    while (cumulative < point && index < n - 1) {
      index += 1;
      cumulative += w[index];
    }
    deals.push(proposals[index]);
  }
  return { deals, ess };
}

/**
 * `logWeight` for many deals of one decision: the per-decision work (observed plays, trick wins,
 * tables) is done once. `rule` is `undefined` (`rollout-v2`), `'to-bid'` (`to-bid-v1`'s rule, the
 * `rules` ablation) or a custom function (then the straightforward `logWeightGeneric` is used).
 * Bit-identical to `logWeight(deal, view, knowledge, eps, <the same rule>)`.
 */
export function makeWeigher(
  view: PlayerView,
  knowledge: PlayKnowledge,
  eps: number,
  rule?: 'to-bid' | ((ctx: RolloutV2Context) => Card),
): (deal: Deal) => number {
  if (typeof rule === 'function' && rule !== chooseRolloutV2Card) {
    return (deal) => logWeightGeneric(deal, view, knowledge, eps, rule);
  }
  const completed = knowledge.playedTricks ?? [];
  const tricks: TrickPlay[][] = [...completed.map((tr) => tr.plays), view.currentTrick];
  const players = view.seats.length;
  const deckCards = buildDeck(knowledge.deck, players);
  const tables = buildFastTables(knowledge.deck, knowledge.trumpSuit, deckCards);
  const chooser = new FastChooser(tables, knowledge, rule === 'to-bid' ? 'to-bid' : 'v2');

  // Every play in chronological order; opponents' plays are the observations.
  interface Step {
    t: number;
    seat: number;
    card: number;
    observed: boolean;
    bid: number;
    tricksWon: number;
    /** Cards the seat plays in this trick or later (indices, chronological), for hand rebuilding. */
    later: number[];
    /** Cards of the trick played before this one. */
    before: number[];
    beforeSeats: number[];
  }
  const wins: number[][] = [];
  const running = new Array<number>(players).fill(0);
  for (let t = 0; t < tricks.length; t += 1) {
    wins.push([...running]);
    if (t < completed.length) running[completed[t].winner] += 1;
  }
  const steps: Step[] = [];
  let anyObserved = false;
  tricks.forEach((plays, t) => {
    plays.forEach((play, p) => {
      const observed = play.seat !== view.you;
      if (observed) anyObserved = true;
      const later: number[] = [];
      for (let u = t; u < tricks.length; u += 1) {
        for (const q of tricks[u])
          if (q.seat === play.seat) later.push(fastIndexOf(tables, q.card));
      }
      steps.push({
        t,
        seat: play.seat,
        card: fastIndexOf(tables, play.card),
        observed,
        bid: view.seats[play.seat]?.bid ?? 0,
        tricksWon: wins[t][play.seat],
        later,
        before: plays.slice(0, p).map((q) => fastIndexOf(tables, q.card)),
        beforeSeats: plays.slice(0, p).map((q) => q.seat),
      });
    });
  });
  if (!anyObserved) return () => 0;

  const size = tables.size;
  const hand = new Int32Array(size);
  const dealHands = new Map<number, Int32Array>();
  const played = new Uint8Array(size);
  const tpCard = new Int32Array(players);
  const tpSeat = new Int32Array(players);

  return (deal) => {
    dealHands.clear();
    played.fill(0);
    let total = 0;
    for (const step of steps) {
      if (step.observed) {
        let base = dealHands.get(step.seat);
        if (base === undefined) {
          const cards = deal.hands.get(step.seat) ?? [];
          base = new Int32Array(cards.length);
          for (let i = 0; i < cards.length; i += 1) base[i] = fastIndexOf(tables, cards[i]);
          dealHands.set(step.seat, base);
        }
        let nh = base.length;
        hand.set(base);
        for (const c of step.later) {
          hand[nh] = c;
          nh += 1;
        }
        let nTp = 0;
        for (let i = 0; i < step.before.length; i += 1) {
          tpCard[nTp] = step.before[i];
          tpSeat[nTp] = step.beforeSeats[i];
          nTp += 1;
        }
        const best = chooser.choose(
          hand,
          nh,
          tpCard,
          tpSeat,
          nTp,
          step.bid,
          step.tricksWon,
          played,
        );
        const hit = best === step.card ? 1 : 0;
        total += Math.log((1 - eps) * hit + eps / chooser.nLegal);
      }
      played[step.card] = 1;
    }
    return total;
  };
}
