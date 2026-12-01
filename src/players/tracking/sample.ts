import { cardId, type Card } from '@/src/domain/cards';
import type { Rng } from '@/src/domain/types';

/** One simulated deal of the unseen cards (spec 17 FR-1723). Never stored or exposed (BR-1704). */
export interface Deal {
  /** Every other seat's full simulated hand: its known cards plus the cards drawn for it. */
  hands: Map<number, Card[]>;
  /** The unseen cards that were never dealt. */
  stock: Card[];
  /** `true` when no consistent deal was found and voids/noTrump were ignored (hidden counts still hold). */
  relaxed: boolean;
}

/** What `sampleDeal` needs; the tracker supplies it. */
export interface SampleInput {
  unseen: readonly Card[];
  known: ReadonlyMap<number, readonly Card[]>;
  hidden: ReadonlyMap<number, number>;
  stock: number;
  voids: ReadonlyMap<number, ReadonlySet<string>>;
  noTrump: ReadonlySet<number>;
  trumpSuit: string | null;
}

/** Failed constrained attempts before the relaxed fallback (FR-1723). */
export const MAX_ATTEMPTS = 50;

/**
 * One attempt: the cards of `unseen` in a random order, each to a random seat that still has room
 * and may hold it, or to the stock (fixed capacity). Returns `null` when a card has nobody to take it.
 */
function attempt(input: SampleInput, rng: Rng, constrained: boolean): Deal | null {
  const seats = [...input.hidden.keys()];
  const room = new Map(input.hidden);
  const drawn = new Map<number, Card[]>(seats.map((s) => [s, []]));
  const stock: Card[] = [];
  let stockRoom = input.stock;
  const order = rng.shuffle(input.unseen);
  for (const card of order) {
    const takers: (number | 'stock')[] = [];
    for (const seat of seats) {
      if ((room.get(seat) ?? 0) <= 0) continue;
      if (constrained) {
        if (input.voids.get(seat)?.has(card.suit)) continue;
        if (input.noTrump.has(seat) && card.suit === input.trumpSuit) continue;
      }
      takers.push(seat);
    }
    if (stockRoom > 0) takers.push('stock');
    if (takers.length === 0) return null;
    const pick = takers[rng.int(0, takers.length - 1)];
    if (pick === 'stock') {
      stock.push(card);
      stockRoom -= 1;
    } else {
      (drawn.get(pick) as Card[]).push(card);
      room.set(pick, (room.get(pick) as number) - 1);
    }
  }
  const hands = new Map<number, Card[]>();
  for (const seat of seats) {
    hands.set(seat, [...(input.known.get(seat) ?? []), ...(drawn.get(seat) as Card[])]);
  }
  return { hands, stock, relaxed: !constrained };
}

/**
 * Samples a deal consistent with the tracker's constraints (FR-1723); after `MAX_ATTEMPTS` failed
 * attempts, a deal that ignores voids and noTrump with `relaxed: true`. Reads only `rng` (FR-1724).
 */
export function sampleDeal(input: SampleInput, rng: Rng): Deal {
  for (let i = 0; i < MAX_ATTEMPTS; i += 1) {
    const deal = attempt(input, rng, true);
    if (deal !== null) return deal;
  }
  const relaxed = attempt(input, rng, false);
  if (relaxed === null) {
    // Unreachable: total capacity equals |unseen|, so an unconstrained attempt always places every card.
    throw new Error(
      `sample: hidden + stock capacity does not match ${input.unseen.length} unseen cards (${input.unseen.map(cardId).join(',')})`,
    );
  }
  return relaxed;
}
