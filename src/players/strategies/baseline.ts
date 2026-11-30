import { cardId, type Card } from '@/src/domain/cards';
import type { LegalMove, PlayerView } from '@/src/domain/types';
import type { AIStrategy } from '../player';

/*
 * The heuristic strategies of spec 15 (§4.1, §7.1, §7.2): `baseline-v1` (bid from a hand estimate,
 * card play that is `natural` or `to-bid` per `playMode`) and `baseline-v1-tobid` (same bids, always
 * the `to-bid` card play). Both support only the french-52 deck (FR-1555).
 */

/** The constants of the `baseline-v1` win-probability table (§7.1) and bid jitter (FR-1500). */
export const BASELINE_V1 = Object.freeze({
  /** Trump of rank `r`: `trumpBase + trumpSpan × ((r − 2) / 12)²`. */
  trumpBase: 0.1,
  trumpSpan: 0.9,
  offAce: 0.75,
  offKing: 0.4,
  offQueen: 0.2,
  /** `v = rng.int(0, 99)`: `v < jitterNoneBelow` → 0, `v < jitterMinusBelow` → −1, else +1. */
  jitterNoneBelow: 70,
  jitterMinusBelow: 85,
});

const SUITS: readonly string[] = ['S', 'H', 'D', 'C'];

/** Rank values of the french-52 deck (§7.1). */
const RANK_VALUE: Readonly<Record<string, number>> = Object.freeze({
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
  A: 14,
});

/** Thrown when a hand holds a card that is not a french-52 card (FR-1555). The message has its id. */
export class UnsupportedDeckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsupportedDeckError';
  }
}

/** `floor(x + 0.5)`, the only rounding of spec 15. */
export function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5);
}

/** The rank value of `card` (2..10, J 11, Q 12, K 13, A 14). Throws `UnsupportedDeckError` otherwise. */
export function rankValue(card: Card): number {
  const value = Object.hasOwn(RANK_VALUE, card.rank) ? RANK_VALUE[card.rank] : undefined;
  if (value === undefined || !SUITS.includes(card.suit)) {
    throw new UnsupportedDeckError(
      `Unsupported card "${cardId(card)}": baseline strategies support only the french-52 deck`,
    );
  }
  return value;
}

/** The probability `p(card)` that `card` wins a trick (§7.1). `trumpSuit` is `null` on a no-trump hand. */
export function winProbability(card: Card, trumpSuit: string | null): number {
  const r = rankValue(card);
  if (trumpSuit !== null && card.suit === trumpSuit) {
    return BASELINE_V1.trumpBase + BASELINE_V1.trumpSpan * ((r - 2) / 12) ** 2;
  }
  if (r === 14) return BASELINE_V1.offAce;
  if (r === 13) return BASELINE_V1.offKing;
  if (r === 12) return BASELINE_V1.offQueen;
  return 0;
}

/** The `est` of §7.1: the sum of `winProbability` over `hand`. */
export function estimateTricks(hand: readonly Card[], trumpSuit: string | null): number {
  let sum = 0;
  for (const card of hand) sum += winProbability(card, trumpSuit);
  return sum;
}

/** Standard 32-bit FNV-1a over the UTF-8 bytes of `text`, as an unsigned integer. */
export function fnv1a32(text: string): number {
  let hash = 2166136261;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= byte;
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

/** The card-play mode of a seat in a hand (FR-1503): a pure function of the three arguments. */
export function playMode(gameId: string, handIndex: number, seat: number): 'natural' | 'to-bid' {
  return fnv1a32(`${gameId}|${handIndex}|${seat}`) % 100 < 50 ? 'natural' : 'to-bid';
}

function assertFrench52(hand: readonly Card[]): void {
  for (const card of hand) rankValue(card);
}

function bidMoves(moves: LegalMove[]): { tricks: number; move: LegalMove }[] {
  const out: { tricks: number; move: LegalMove }[] = [];
  for (const move of moves) {
    if (move.move.type === 'bid') out.push({ tricks: move.move.tricks, move });
  }
  return out;
}

/** FR-1500: the legal bid nearest to the jittered estimate; ties go to the lower `tricks`. */
function chooseBid(
  view: PlayerView,
  moves: LegalMove[],
  rng: { int(a: number, b: number): number },
) {
  const trumpSuit = view.trumpCard === null ? null : view.trumpCard.suit;
  const cardsDealt = view.yourHand.length;
  const v = rng.int(0, 99);
  const jitter = v < BASELINE_V1.jitterNoneBelow ? 0 : v < BASELINE_V1.jitterMinusBelow ? -1 : 1;
  const target = Math.min(
    Math.max(roundHalfUp(estimateTricks(view.yourHand, trumpSuit)) + jitter, 0),
    cardsDealt,
  );
  let best: { tricks: number; move: LegalMove } | null = null;
  for (const candidate of bidMoves(moves)) {
    if (best === null) {
      best = candidate;
      continue;
    }
    const d = Math.abs(candidate.tricks - target);
    const bd = Math.abs(best.tricks - target);
    if (d < bd || (d === bd && candidate.tricks < best.tricks)) best = candidate;
  }
  if (best === null) throw new Error('baseline: no legal bid move');
  return best.move;
}

/** Strength of a card in the current trick (§7.2): trump over the led suit over other suits. */
function strength(card: Card, trumpSuit: string | null, ledSuit: string | null): number {
  const tier = card.suit === trumpSuit ? 2 : card.suit === ledSuit ? 1 : 0;
  return tier * 100 + rankValue(card);
}

type Rule = 'win' | 'lose';

/** §7.2 card choice. Ties between equal strength go to the first move in `moves`. */
function choosePlay(view: PlayerView, moves: LegalMove[], rule: Rule): LegalMove {
  const trumpSuit = view.trumpCard === null ? null : view.trumpCard.suit;
  const plays = view.currentTrick;
  const ledSuit = plays.length === 0 ? null : plays[0].card.suit;
  const cards: { move: LegalMove; s: number }[] = [];
  for (const move of moves) {
    if (move.move.type === 'play') {
      cards.push({ move, s: strength(move.move.card, trumpSuit, ledSuit) });
    }
  }
  if (cards.length === 0) throw new Error('baseline: no legal play move');

  const weakest = (list: typeof cards) => list.reduce((a, b) => (b.s < a.s ? b : a));
  const strongest = (list: typeof cards) => list.reduce((a, b) => (b.s > a.s ? b : a));

  if (plays.length === 0) {
    return (rule === 'win' ? strongest(cards) : weakest(cards)).move;
  }
  let winner = -1;
  for (const play of plays) winner = Math.max(winner, strength(play.card, trumpSuit, ledSuit));
  if (rule === 'win') {
    const beating = cards.filter((c) => c.s > winner);
    return weakest(beating.length > 0 ? beating : cards).move;
  }
  const notBeating = cards.filter((c) => c.s <= winner);
  return (notBeating.length > 0 ? strongest(notBeating) : weakest(cards)).move;
}

/**
 * The rule a `to-bid` seat applies: win while `tricksWon < bid`, lose once `tricksWon ≥ bid`
 * (FR-1502). Exported for `tree-bid-v1`, which plays exactly like this (FR-1552).
 */
export function chooseToBidPlay(view: PlayerView, moves: LegalMove[]): LegalMove {
  const me = view.you === null ? undefined : view.seats[view.you];
  const bid = me?.bid ?? 0;
  const tricksWon = me?.tricksWon ?? 0;
  return choosePlay(view, moves, tricksWon < bid ? 'win' : 'lose');
}

function isBidding(moves: LegalMove[]): boolean {
  return moves.length > 0 && moves[0].move.type === 'bid';
}

/** `baseline-v1` (FR-1500..FR-1504): `play_mode` from `playMode(gameId, handIndex, you)`. */
export const baselineStrategy: AIStrategy = {
  name: 'baseline-v1',
  choose(view, moves, rng) {
    assertFrench52(view.yourHand);
    if (isBidding(moves)) return chooseBid(view, moves, rng);
    const mode = playMode(view.gameId, view.handIndex, view.you ?? -1);
    return mode === 'natural' ? choosePlay(view, moves, 'win') : chooseToBidPlay(view, moves);
  },
};

/** `baseline-v1-tobid` (FR-1506): the bids of `baseline-v1`, always the `to-bid` card play. */
export const baselineToBidStrategy: AIStrategy = {
  name: 'baseline-v1-tobid',
  choose(view, moves, rng) {
    assertFrench52(view.yourHand);
    if (isBidding(moves)) return chooseBid(view, moves, rng);
    return chooseToBidPlay(view, moves);
  },
};
