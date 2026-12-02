import { cardId, type Card } from '@/src/domain/cards';
import type { DeckDefinition } from '@/src/domain/decks';
import type { TrickPlay } from '@/src/domain/types';
import { cardStrength, chooseToBidCard } from './to-bid';

/*
 * `rollout-v2` (spec 19 §7.1, FR-1901): the card choice of every seat inside a rollout. It is
 * `to-bid-v1` plus two rules for a seat that LEADS in win mode with `need < r`:
 *   R1 (trump economy): lead the strongest non-trump legal card, else the weakest trump.
 *   R2 (masters first): if the hand holds a non-trump master, lead the highest master of the
 *      non-trump suit with the most cards in hand; R2 overrides R1.
 * Everything else (following, lose mode, `need >= r`) delegates to `chooseToBidCard`.
 * Pure; it reads only its context (BR-1904), which holds the seat's own hand and public data.
 */

/** Everything `chooseRolloutV2Card` reads. No field holds another seat's hand (BR-1904). */
export interface RolloutV2Context {
  /** Legal cards, in legal-move order (ties go to the first). Must not be empty. */
  readonly legal: readonly Card[];
  /** The seat's full hand (legal or not). */
  readonly hand: readonly Card[];
  readonly trickPlays: readonly TrickPlay[];
  /** `null` on a no-trump hand. */
  readonly trumpSuit: string | null;
  readonly deck: DeckDefinition;
  /** The seat's public bid. */
  readonly bid: number;
  readonly tricksWon: number;
  /** Ids (`cardId`) of every card played so far, including the current trick. Built by the caller. */
  readonly playedIds: ReadonlySet<string>;
  /** The full dealt deck for this player count, in deck order (`buildDeck(deck, players)`). Built by the caller. */
  readonly deckCards: readonly Card[];
}

/**
 * True when no card of `card`'s suit with a higher rank is in `deckCards`, not in `playedIds` and
 * not in `hand`. The face-up trump card and the stock count as unplayed (conservative).
 */
export function isMaster(
  card: Card,
  hand: readonly Card[],
  playedIds: ReadonlySet<string>,
  deckCards: readonly Card[],
  deck: DeckDefinition,
): boolean {
  const position = deck.ranksHighToLow.indexOf(card.rank);
  const inHand = new Set(hand.map(cardId));
  return !deckCards.some(
    (other) =>
      other.suit === card.suit &&
      deck.ranksHighToLow.indexOf(other.rank) < position &&
      !playedIds.has(cardId(other)) &&
      !inHand.has(cardId(other)),
  );
}

/** The `rollout-v2` card choice (spec 19 §7.1). */
export function chooseRolloutV2Card(ctx: RolloutV2Context): Card {
  const { legal, hand, trickPlays, trumpSuit, deck, bid, tricksWon } = ctx;
  if (legal.length === 0) throw new Error('rollout-v2: no legal card');
  const need = bid - tricksWon;
  const leading = trickPlays.length === 0;
  if (!leading || need <= 0 || need >= hand.length) {
    return chooseToBidCard(legal, trickPlays, trumpSuit, deck, bid, tricksWon);
  }

  const strength = (card: Card) => cardStrength(card, trumpSuit, null, deck);
  const best = (cards: readonly Card[]) =>
    cards.reduce((a, b) => (strength(b) > strength(a) ? b : a));

  // R2. Masters of non-trump suits; suit with the most cards in hand wins. Tie order: the order in
  // which suits first appear in `deckCards` (D-001). Within the suit, the highest-ranked master.
  const nonTrump = legal.filter((c) => c.suit !== trumpSuit);
  const masters = nonTrump.filter((c) => isMaster(c, hand, ctx.playedIds, ctx.deckCards, deck));
  if (masters.length > 0) {
    const suitOrder: string[] = [];
    for (const c of ctx.deckCards) if (!suitOrder.includes(c.suit)) suitOrder.push(c.suit);
    const count = (suit: string) => hand.filter((c) => c.suit === suit).length;
    const suits = [...new Set(masters.map((c) => c.suit))].sort(
      (a, b) => count(b) - count(a) || suitOrder.indexOf(a) - suitOrder.indexOf(b),
    );
    return best(masters.filter((c) => c.suit === suits[0]));
  }

  // R1. Strongest non-trump legal card, else the weakest trump.
  if (nonTrump.length > 0) return best(nonTrump);
  return legal.reduce((a, b) => (strength(b) < strength(a) ? b : a));
}
