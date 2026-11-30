import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { PlayerView, PlayKnowledge, Rng, TrickPlay } from '@/src/domain/types';
import { sampleDeal, type Deal } from './sample';

/** What a seat can infer about the other seats' cards (spec 17 §7.3). Pure data plus `sample`. */
export interface Tracker {
  /** Cards that are in no known place: other seats' hands and the never-dealt stock. */
  unseen: Card[];
  /** The cards known to be in a seat's hand (the dealer's face-up trump card); every other seat `[]`. */
  known: Map<number, Card[]>;
  /** Per other seat: cards in hand that are not known. */
  hidden: Map<number, number>;
  /** `|unseen| - sum(hidden)`: unseen cards that were never dealt. */
  stock: number;
  /** Per other seat: suits it cannot hold. */
  voids: Map<number, Set<string>>;
  /** Seats that cannot hold a trump. */
  noTrump: Set<number>;
  /** A deal consistent with the above, drawn from `rng` only (FR-1723, FR-1724). */
  sample(rng: Rng): Deal;
}

/** Records each seat that did not follow the led suit, in `plays` (play order). */
function scanTrick(
  plays: readonly TrickPlay[],
  knowledge: PlayKnowledge,
  voids: Map<number, Set<string>>,
  noTrump: Set<number>,
): void {
  if (plays.length < 2) return;
  const { trumpSuit, rules } = knowledge;
  const led = plays[0].card.suit;
  for (let i = 1; i < plays.length; i += 1) {
    const { seat, card } = plays[i];
    if (card.suit === led) continue;
    voids.get(seat)?.add(led);
    if (trumpSuit === null || !rules.mustTrumpWhenVoid) continue;
    if (led === trumpSuit || card.suit === trumpSuit) continue;
    const trumpOnTable = plays.slice(0, i).some((p) => p.card.suit === trumpSuit);
    const mayHoldTrump =
      trumpOnTable && rules.mustOvertrump && rules.whenCannotOvertrump === 'any-card';
    if (!mayHoldTrump && voids.has(seat)) noTrump.add(seat);
  }
}

/**
 * Derives what the deciding seat knows about the other seats' cards from its view and the hand's
 * history (spec 17 FR-1720..1722). Pure. Throws when `knowledge.playedTricks` is `null` (a hand
 * without history) or the view is a spectator's; callers check first.
 */
export function track(view: PlayerView, knowledge: PlayKnowledge): Tracker {
  const { playedTricks } = knowledge;
  if (playedTricks === null) {
    throw new Error(
      'track: knowledge.playedTricks is null (hand has no history); check before calling',
    );
  }
  const me = view.you;
  if (me === null) throw new Error('track: view.you is null; a tracker needs a deciding seat');

  const players = view.seats.length;
  const gone = new Set<string>(view.yourHand.map(cardId));
  for (const trick of playedTricks) for (const p of trick.plays) gone.add(cardId(p.card));
  for (const p of view.currentTrick) gone.add(cardId(p.card));
  if (view.trumpCard !== null) gone.add(cardId(view.trumpCard));
  const unseen = buildDeck(knowledge.deck, players).filter((c) => !gone.has(cardId(c)));

  const known = new Map<number, Card[]>();
  const hidden = new Map<number, number>();
  const voids = new Map<number, Set<string>>();
  for (const s of view.seats) {
    if (s.seat === me) continue;
    known.set(s.seat, []);
    voids.set(s.seat, new Set());
  }
  const trumpCard = view.trumpCard;
  if (trumpCard !== null && view.trumpCardInDealerHand && view.dealer !== me) {
    const trumpId = cardId(trumpCard);
    const played =
      playedTricks.some((t) => t.plays.some((p) => cardId(p.card) === trumpId)) ||
      view.currentTrick.some((p) => cardId(p.card) === trumpId);
    if (!played) known.set(view.dealer, [trumpCard]);
  }
  let hiddenTotal = 0;
  for (const s of view.seats) {
    if (s.seat === me) continue;
    const n = s.cardCount - (known.get(s.seat) as Card[]).length;
    hidden.set(s.seat, n);
    hiddenTotal += n;
  }
  const stock = unseen.length - hiddenTotal;
  if (stock < 0) {
    throw new Error(`track: ${hiddenTotal} hidden cards but only ${unseen.length} unseen`);
  }

  const noTrump = new Set<number>();
  if (knowledge.rules.mustFollowSuit) {
    for (const trick of playedTricks) scanTrick(trick.plays, knowledge, voids, noTrump);
    scanTrick(view.currentTrick, knowledge, voids, noTrump);
  }

  const tracker: Tracker = {
    unseen,
    known,
    hidden,
    stock,
    voids,
    noTrump,
    sample: (rng) =>
      sampleDeal(
        { unseen, known, hidden, stock, voids, noTrump, trumpSuit: knowledge.trumpSuit },
        rng,
      ),
  };
  return tracker;
}
