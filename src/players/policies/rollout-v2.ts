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

/*
 * Fast equivalent of `chooseRolloutV2Card` / `chooseToBidCard` working on card indices (positions
 * in `deckCards`) instead of card objects, for the rollout and weighting loops of `plan-play-v2`.
 * It must return exactly the same card as the pure functions above (tests compare them); it only
 * avoids allocation. The seat's legal cards are computed inline for every rule configuration the
 * engine's `legalPlays` can be asked about, and `knowledge.legalPlays` is used in the one case that
 * depends on rule flags `PlayKnowledge` does not expose (a follower holding both beating and
 * non-beating cards of the led suit).
 */

/** Per-deck lookup tables. Built once per decision (or cached by the caller). */
export interface FastTables {
  readonly deckCards: readonly Card[];
  readonly size: number;
  /** Suit index of the trump suit, `-1` for no trump. */
  readonly trump: number;
  /** Per card index: suit index (order of first appearance in `deckCards`). */
  readonly suit: Int16Array;
  /** Per card index: rank position, 0 = highest. */
  readonly pos: Int16Array;
  /** Per card index: `ranks - 1 - pos` (the rank term of `cardStrength`). */
  readonly rankVal: Int16Array;
  /** Per suit: its card indices, highest rank first. */
  readonly bySuit: readonly Int32Array[];
  readonly suitCount: number;
  readonly suitIndex: ReadonlyMap<string, number>;
  readonly rankIndex: ReadonlyMap<string, number>;
  /** `suitIndex * ranks + pos` -> card index, `-1` when that card is not in the deck. */
  readonly cardAt: Int32Array;
  readonly ranks: number;
  /** Card object -> index memo (tracker deals share their card objects). */
  readonly memo: Map<Card, number>;
}

export function buildFastTables(
  deck: DeckDefinition,
  trumpSuit: string | null,
  deckCards: readonly Card[],
): FastTables {
  const ranks = deck.ranksHighToLow.length;
  const rankIndex = new Map<string, number>();
  deck.ranksHighToLow.forEach((r, i) => rankIndex.set(r, i));
  const suitIndex = new Map<string, number>();
  for (const c of deckCards) if (!suitIndex.has(c.suit)) suitIndex.set(c.suit, suitIndex.size);
  const size = deckCards.length;
  const suit = new Int16Array(size);
  const pos = new Int16Array(size);
  const rankVal = new Int16Array(size);
  const cardAt = new Int32Array(suitIndex.size * ranks).fill(-1);
  const lists: number[][] = Array.from({ length: suitIndex.size }, () => []);
  deckCards.forEach((c, i) => {
    const s = suitIndex.get(c.suit) as number;
    const p = rankIndex.get(c.rank);
    if (p === undefined) throw new Error(`rollout-v2: rank "${c.rank}" is not in the deck`);
    suit[i] = s;
    pos[i] = p;
    rankVal[i] = ranks - 1 - p;
    cardAt[s * ranks + p] = i;
    lists[s].push(i);
  });
  const bySuit = lists.map((l) => Int32Array.from(l.sort((a, b) => pos[a] - pos[b])));
  const trump = trumpSuit === null ? -1 : (suitIndex.get(trumpSuit) ?? -1);
  return {
    deckCards,
    size,
    trump,
    suit,
    pos,
    rankVal,
    bySuit,
    suitCount: suitIndex.size,
    suitIndex,
    rankIndex,
    cardAt,
    ranks,
    memo: new Map<Card, number>(),
  };
}

/** Index of `card` in `tables.deckCards`, or `-1` when it is not a card of the deck. */
export function fastIndexOf(tables: FastTables, card: Card): number {
  const known = tables.memo.get(card);
  if (known !== undefined) return known;
  const index = lookupIndex(tables, card);
  tables.memo.set(card, index);
  return index;
}

function lookupIndex(tables: FastTables, card: Card): number {
  const s = tables.suitIndex.get(card.suit);
  const p = tables.rankIndex.get(card.rank);
  if (s === undefined || p === undefined) return -1;
  return tables.cardAt[s * tables.ranks + p];
}

/** The rule's inputs that are not card tables. */
export interface FastKnowledge {
  readonly rules: {
    readonly mustTrumpWhenVoid: boolean;
    readonly mustOvertrump: boolean;
    readonly whenCannotOvertrump: 'any-trump' | 'any-card';
  };
  legalPlays(cards: readonly Card[], trickPlays: readonly TrickPlay[]): Card[];
}

/** A reusable card chooser (holds scratch buffers; not re-entrant). */
export class FastChooser {
  /** Legal cards (indices, hand order) of the last `choose` call; the first `nLegal` entries. */
  readonly legal: Int32Array;
  nLegal = 0;
  private readonly mark: Int32Array;
  private stamp = 0;
  private readonly count: Int32Array;

  constructor(
    private readonly t: FastTables,
    private readonly k: FastKnowledge,
    /** `'v2'`: `rollout-v2`; `'to-bid'`: `to-bid-v1`'s rule. */
    private readonly mode: 'v2' | 'to-bid',
  ) {
    this.legal = new Int32Array(t.size);
    this.mark = new Int32Array(t.size);
    this.count = new Int32Array(t.suitCount);
  }

  /** The legal cards of `hand[0..nh)` facing the trick `tpCard[0..nTp)`, written to `this.legal`. */
  legalInto(
    hand: Int32Array,
    nh: number,
    tpCard: Int32Array,
    tpSeat: Int32Array,
    nTp: number,
  ): number {
    const { suit, pos, trump } = this.t;
    const out = this.legal;
    if (nTp === 0) {
      for (let i = 0; i < nh; i += 1) out[i] = hand[i];
      return nh;
    }
    const led = suit[tpCard[0]];
    const none = 1 << 30;
    let hlPos = none;
    let htPos = none;
    for (let i = 0; i < nTp; i += 1) {
      const c = tpCard[i];
      if (suit[c] === led && pos[c] < hlPos) hlPos = pos[c];
      if (suit[c] === trump && pos[c] < htPos) htPos = pos[c];
    }
    let n = 0;
    let beaters = 0;
    for (let i = 0; i < nh; i += 1) {
      const c = hand[i];
      if (suit[c] === led) {
        out[n] = c;
        n += 1;
        if (pos[c] < hlPos) beaters += 1;
      }
    }
    if (n > 0) {
      if (n === 1 || beaters === 0 || beaters === n) return n;
      return this.viaEngine(hand, nh, tpCard, tpSeat, nTp);
    }
    if (trump < 0 || !this.k.rules.mustTrumpWhenVoid) return this.copyAll(hand, nh);
    for (let i = 0; i < nh; i += 1) {
      const c = hand[i];
      if (suit[c] === trump) {
        out[n] = c;
        n += 1;
      }
    }
    if (n === 0) return this.copyAll(hand, nh);
    if (htPos < none && this.k.rules.mustOvertrump) {
      let m = 0;
      for (let i = 0; i < n; i += 1) {
        if (pos[out[i]] < htPos) {
          out[m] = out[i];
          m += 1;
        }
      }
      if (m > 0) return m;
      // nothing kept: `out` still holds every trump
      return this.k.rules.whenCannotOvertrump === 'any-trump' ? n : this.copyAll(hand, nh);
    }
    return n;
  }

  private copyAll(hand: Int32Array, nh: number): number {
    for (let i = 0; i < nh; i += 1) this.legal[i] = hand[i];
    return nh;
  }

  private viaEngine(
    hand: Int32Array,
    nh: number,
    tpCard: Int32Array,
    tpSeat: Int32Array,
    nTp: number,
  ): number {
    const cards = this.t.deckCards;
    const hc: Card[] = [];
    for (let i = 0; i < nh; i += 1) hc.push(cards[hand[i]]);
    const plays: TrickPlay[] = [];
    for (let i = 0; i < nTp; i += 1) plays.push({ seat: tpSeat[i], card: cards[tpCard[i]] });
    const legal = this.k.legalPlays(hc, plays);
    for (let i = 0; i < legal.length; i += 1) {
      this.legal[i] = fastIndexOf(this.t, legal[i]);
    }
    return legal.length;
  }

  /**
   * The card (index) the rule plays for a seat holding `hand[0..nh)` facing `tpCard[0..nTp)`
   * (`tpSeat` is only read for the engine fallback). `played[i]` is 1 when card `i` has been played.
   * `this.nLegal` holds the number of legal cards afterwards.
   */
  choose(
    hand: Int32Array,
    nh: number,
    tpCard: Int32Array,
    tpSeat: Int32Array,
    nTp: number,
    bid: number,
    tricksWon: number,
    played: Uint8Array,
  ): number {
    const nl = this.legalInto(hand, nh, tpCard, tpSeat, nTp);
    this.nLegal = nl;
    if (nl === 0) throw new Error('rollout-v2: no legal card');
    const need = bid - tricksWon;
    if (this.mode === 'v2' && nTp === 0 && need > 0 && need < nh) {
      return this.leadWin(hand, nh, nl, played);
    }
    return this.toBid(nl, nTp, tpCard, tricksWon < bid);
  }

  private strength(c: number, led: number): number {
    const s = this.t.suit[c];
    return (s === this.t.trump ? 2 : s === led ? 1 : 0) * 100 + this.t.rankVal[c];
  }

  private toBid(nl: number, nTp: number, tpCard: Int32Array, win: boolean): number {
    const legal = this.legal;
    const led = nTp === 0 ? -1 : this.t.suit[tpCard[0]];
    if (nTp === 0) {
      let best = legal[0];
      let bs = this.strength(best, led);
      for (let i = 1; i < nl; i += 1) {
        const s = this.strength(legal[i], led);
        if (win ? s > bs : s < bs) {
          best = legal[i];
          bs = s;
        }
      }
      return best;
    }
    let winner = -1;
    for (let i = 0; i < nTp; i += 1) winner = Math.max(winner, this.strength(tpCard[i], led));
    let best = -1;
    let bs = 0;
    if (win) {
      // weakest card that beats the winner
      for (let i = 0; i < nl; i += 1) {
        const s = this.strength(legal[i], led);
        if (s > winner && (best < 0 || s < bs)) {
          best = legal[i];
          bs = s;
        }
      }
    } else {
      // strongest card that does not beat the winner
      for (let i = 0; i < nl; i += 1) {
        const s = this.strength(legal[i], led);
        if (s <= winner && (best < 0 || s > bs)) {
          best = legal[i];
          bs = s;
        }
      }
    }
    if (best >= 0) return best;
    best = legal[0];
    bs = this.strength(best, led);
    for (let i = 1; i < nl; i += 1) {
      const s = this.strength(legal[i], led);
      if (s < bs) {
        best = legal[i];
        bs = s;
      }
    }
    return best;
  }

  /** R2 then R1: a leading seat in win mode with `0 < need < hand size`. */
  private leadWin(hand: Int32Array, nh: number, nl: number, played: Uint8Array): number {
    const { suit, trump } = this.t;
    const legal = this.legal;
    this.stamp += 1;
    const stamp = this.stamp;
    this.count.fill(0);
    for (let i = 0; i < nh; i += 1) {
      this.mark[hand[i]] = stamp;
      this.count[suit[hand[i]]] += 1;
    }
    // R2: masters of non-trump suits; the suit with the most cards in hand (ties: suit order).
    let bestSuit = -1;
    for (let i = 0; i < nl; i += 1) {
      const c = legal[i];
      const s = suit[c];
      if (s === trump) continue;
      if (bestSuit >= 0) {
        const cs = this.count[s];
        const cb = this.count[bestSuit];
        if (cs < cb || (cs === cb && s >= bestSuit)) continue;
      }
      if (this.isMaster(c, played, stamp)) bestSuit = s;
    }
    if (bestSuit >= 0) {
      // the highest-ranked master of that suit (first in legal order on equal strength)
      let best = -1;
      for (let i = 0; i < nl; i += 1) {
        const c = legal[i];
        if (suit[c] !== bestSuit) continue;
        if (!this.isMaster(c, played, stamp)) continue;
        if (best < 0 || this.strength(c, -1) > this.strength(best, -1)) best = c;
      }
      return best;
    }
    // R1: strongest non-trump legal card, else the weakest trump.
    let best = -1;
    for (let i = 0; i < nl; i += 1) {
      const c = legal[i];
      if (suit[c] === trump) continue;
      if (best < 0 || this.strength(c, -1) > this.strength(best, -1)) best = c;
    }
    if (best >= 0) return best;
    best = legal[0];
    for (let i = 1; i < nl; i += 1) {
      if (this.strength(legal[i], -1) < this.strength(best, -1)) best = legal[i];
    }
    return best;
  }

  private isMaster(c: number, played: Uint8Array, stamp: number): boolean {
    const list = this.t.bySuit[this.t.suit[c]];
    for (let j = 0; j < list.length && this.t.pos[list[j]] < this.t.pos[c]; j += 1) {
      const d = list[j];
      if (played[d] === 0 && this.mark[d] !== stamp) return false;
    }
    return true;
  }
}
