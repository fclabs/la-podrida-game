import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck } from '@/src/domain/decks';
import type { PlayerView, PlayKnowledge, TrickPlay } from '@/src/domain/types';
import { chooseRolloutV2Card } from '@/src/players/policies/rollout-v2';

/**
 * The straightforward oracle for the `plan-play-v2` rollout (spec 19 FR-1905). Written
 * independently of `src/players/policies/plan-play-v2.ts`: it keeps a list of played cards and
 * rebuilds the played-id set for every choice. Returns the mean points of the deciding seat for
 * each candidate card over `deals` (hands by seat; the deciding seat's hand is `view.yourHand`).
 */
export function rolloutReference(
  view: PlayerView,
  knowledge: PlayKnowledge,
  deals: readonly { hands: Map<number, Card[]> }[],
  candidates: readonly Card[],
): number[] {
  const me = view.you as number;
  const n = view.seats.length;
  const deckCards = buildDeck(knowledge.deck, n);
  const history: Card[] = [];
  for (const t of knowledge.playedTricks ?? []) for (const p of t.plays) history.push(p.card);
  for (const p of view.currentTrick) history.push(p.card);
  return candidates.map((card) => {
    let total = 0;
    for (const deal of deals) {
      const hands = view.seats.map((s) =>
        s.seat === me ? [...view.yourHand] : [...(deal.hands.get(s.seat) as Card[])],
      );
      const tricks = view.seats.map((s) => s.tricksWon);
      const bids = view.seats.map((s) => s.bid ?? 0);
      const played = [...history];
      let table: TrickPlay[] = [...view.currentTrick];
      let next = me;
      let first = true;
      while (hands[me].length > 0) {
        while (table.length < n) {
          const seat = next;
          const hand = hands[seat];
          let chosen: Card;
          if (first && seat === me) {
            chosen = card;
            first = false;
          } else {
            chosen = chooseRolloutV2Card({
              legal: knowledge.legalPlays(hand, table),
              hand,
              trickPlays: table,
              trumpSuit: knowledge.trumpSuit,
              deck: knowledge.deck,
              bid: bids[seat],
              tricksWon: tricks[seat],
              playedIds: new Set(played.map(cardId)),
              deckCards,
            });
          }
          hand.splice(
            hand.findIndex((x) => cardId(x) === cardId(chosen)),
            1,
          );
          played.push(chosen);
          table.push({ seat, card: chosen });
          next = (seat + 1) % n;
        }
        const winner = knowledge.trickWinner(table);
        tricks[winner] += 1;
        table = [];
        next = winner;
      }
      total += knowledge.points(bids[me], tricks[me]);
    }
    return total / deals.length;
  });
}
