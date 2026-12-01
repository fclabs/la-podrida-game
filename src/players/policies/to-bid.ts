import { cardId, type Card } from '@/src/domain/cards';
import type { DeckDefinition } from '@/src/domain/decks';
import type { LegalMove, TrickPlay } from '@/src/domain/types';
import type { PlayPolicy } from '../player';

/*
 * `to-bid-v1` (spec 17 FR-1730): the card play of a seat that wants to take exactly its bid. Win
 * while `tricksWon < bid`, lose otherwise (spec 15 §7.2). Deck-agnostic: a card's strength is
 * `tier × 100 + rankIndex`, tier 2 trump / 1 led suit / 0 other, rankIndex counted from the lowest
 * rank of the deck. Ties go to the first card in the given order.
 */

/** Strength of `card` in a trick led with `ledSuit` (`null` when leading). Throws for a rank not in `deck`. */
export function cardStrength(
  card: Card,
  trumpSuit: string | null,
  ledSuit: string | null,
  deck: DeckDefinition,
): number {
  const position = deck.ranksHighToLow.indexOf(card.rank);
  if (position < 0) {
    throw new Error(`to-bid: rank "${card.rank}" of card "${cardId(card)}" is not in the deck`);
  }
  const tier = card.suit === trumpSuit ? 2 : card.suit === ledSuit ? 1 : 0;
  return tier * 100 + (deck.ranksHighToLow.length - 1 - position);
}

/**
 * The `to-bid` rule from plain arguments (usable for any simulated seat): picks one of the legal
 * `cards` (in legal-move order) facing `trickPlays`, applying the win rule while `tricksWon < bid`
 * and the lose rule otherwise. Pure; draws no RNG. `cards` must not be empty.
 */
export function chooseToBidCard(
  cards: readonly Card[],
  trickPlays: readonly TrickPlay[],
  trumpSuit: string | null,
  deck: DeckDefinition,
  bid: number,
  tricksWon: number,
): Card {
  if (cards.length === 0) throw new Error('to-bid: no legal card');
  const win = tricksWon < bid;
  const ledSuit = trickPlays.length === 0 ? null : trickPlays[0].card.suit;
  const scored = cards.map((card) => ({ card, s: cardStrength(card, trumpSuit, ledSuit, deck) }));
  type Scored = (typeof scored)[number];
  const weakest = (list: Scored[]) => list.reduce((a, b) => (b.s < a.s ? b : a));
  const strongest = (list: Scored[]) => list.reduce((a, b) => (b.s > a.s ? b : a));

  if (trickPlays.length === 0) return (win ? strongest(scored) : weakest(scored)).card;
  let winner = -1;
  for (const play of trickPlays) {
    winner = Math.max(winner, cardStrength(play.card, trumpSuit, ledSuit, deck));
  }
  if (win) {
    const beating = scored.filter((c) => c.s > winner);
    return weakest(beating.length > 0 ? beating : scored).card;
  }
  const notBeating = scored.filter((c) => c.s <= winner);
  return (notBeating.length > 0 ? strongest(notBeating) : weakest(scored)).card;
}

/** The `to-bid-v1` play policy (FR-1730). Requires `knowledge` (always set by `runAiLoop`). */
export const toBidPolicy: PlayPolicy = {
  name: 'to-bid-v1',
  choose(view, moves, _rng, knowledge) {
    const plays: { move: LegalMove; card: Card }[] = [];
    for (const move of moves) {
      if (move.move.type === 'play') plays.push({ move, card: move.move.card });
    }
    if (plays.length === 0) throw new Error('to-bid-v1: no legal play move');
    const me = view.you === null ? undefined : view.seats[view.you];
    const chosen = chooseToBidCard(
      plays.map((p) => p.card),
      view.currentTrick,
      view.trumpCard === null ? null : view.trumpCard.suit,
      knowledge.deck,
      me?.bid ?? 0,
      me?.tricksWon ?? 0,
    );
    const id = cardId(chosen);
    const found = plays.find((p) => cardId(p.card) === id);
    if (found === undefined) throw new Error('to-bid-v1: chosen card not among the moves');
    return found.move;
  },
};
