import { cardId, type Card } from '@/src/domain/cards';
import { buildDeck, FRENCH_52 } from '@/src/domain/decks';
import type { PlayerView, PlayKnowledge } from '@/src/domain/types';
import { rankValue } from '../strategies/baseline';

/*
 * The per-card play features of spec 20 §7.1 (`PLAY_FEATURES_VERSION = 1`) for the split card-play
 * model. A model input is one vector per (decision, candidate card): the State block (identical for
 * every candidate), then the Hand block, then the Candidate block. Everything is computed from the
 * deciding seat's public information (BR-2003): `PlayInput` has no field that can carry another
 * seat's hand or the stock. The Python side (`play_features.py`, Iteration 5) must reproduce
 * `playFeatures` within 1e-9. Every value is an integer or a 0/1 flag stored as a float64.
 *
 * Definitions fixed here (DECISIONS D-008..D-011):
 *  - Strength of a card (spec 15 §7.2): `tier * 100 + (rankValue - 2)`, tier 2 trump, 1 led suit,
 *    0 other; a card beats another iff its strength is greater (off-suit cards of different suits
 *    compare by rank, as in `to-bid-v1`).
 *  - Led suit: the suit of the first card of `current_trick`; when leading, the candidate's own
 *    suit is treated as the led suit (per card, also for the masters counted in the Hand block).
 *  - Unseen cards: the 52 cards minus `your_hand` minus `cards_played_this_hand`; this includes
 *    the face-up trump card (it can beat a card while it is in the dealer's hand) and the stock.
 *  - Master: no unseen card has a greater strength (with the led suit as above).
 *  - Known voids are derived from `cards_played_this_hand` and `current_trick` alone: the first
 *    trick is led by `dealer + 1`, a trick's winner leads the next one, and a seat that did not
 *    follow the led suit holds none of it (every `french-52` preset forces following suit).
 */

/** Version of the play feature definitions (BR-2001); also a field of the model files. */
export const PLAY_FEATURES_VERSION = 1;

/** State block: identical for every candidate of a decision (13 features, in this order). */
export const PLAY_STATE_FEATURE_NAMES: readonly string[] = Object.freeze([
  'n_players',
  'cards_dealt',
  'trick_number',
  'tricks_left',
  'position_in_trick',
  'is_leader',
  'seats_after',
  'bid',
  'tricks_won',
  'need',
  'others_need_sum',
  'others_over_count',
  'no_trump',
]);

/** Hand block: cards in hand (4 features); `led_suit_in_hand` depends on the candidate when leading. */
export const PLAY_HAND_FEATURE_NAMES: readonly string[] = Object.freeze([
  'cards_in_hand',
  'trumps_in_hand',
  'led_suit_in_hand',
  'masters_in_hand',
]);

/** Candidate block: the candidate card and the legal-move list (12 features, in this order). */
export const PLAY_CANDIDATE_FEATURE_NAMES: readonly string[] = Object.freeze([
  'rank_value',
  'is_trump',
  'is_led_suit',
  'is_off_suit',
  'beats_winner',
  'is_master',
  'unseen_higher_in_suit',
  'unseen_trumps',
  'is_lowest_legal',
  'is_highest_legal',
  'n_legal',
  'known_voids_after',
]);

/** The 29 feature names in vector order: State, then Hand, then Candidate. */
export const PLAY_FEATURE_NAMES: readonly string[] = Object.freeze([
  ...PLAY_STATE_FEATURE_NAMES,
  ...PLAY_HAND_FEATURE_NAMES,
  ...PLAY_CANDIDATE_FEATURE_NAMES,
]);

/**
 * The one input of the feature functions; the names are the dataset columns (snake_case). Cards
 * are ids (`<rank><suit>`, e.g. `10S`). `trick_number` is 0-based: the number of tricks already
 * completed in the hand (the recorded column). `legal_cards` are the ids of the legal plays.
 */
export interface PlayInput {
  n_players: number;
  /** Cards dealt to each seat this hand. */
  cards_dealt: number;
  dealer: number;
  seat: number;
  /** Trump suit letter, or `null` on a no-trump hand. */
  trump_suit: string | null;
  your_hand: readonly string[];
  /** Per seat, every bid (all seats have bid when cards are played). */
  bids_so_far: readonly number[];
  tricks_won_so_far: readonly number[];
  /** The plays of the trick in progress, in play order. */
  current_trick: readonly { seat: number; card: string }[];
  /** Every card played this hand in play order, completed tricks then the trick in progress. */
  cards_played_this_hand: readonly string[];
  trick_number: number;
  legal_cards: readonly string[];
}

function parseId(id: string): Card {
  return { suit: id.slice(-1), rank: id.slice(0, -1) };
}

/** Spec 15 §7.2 strength; `ledSuit` is `null` when no suit is led. Throws UnsupportedDeckError. */
function strength(card: Card, trumpSuit: string | null, ledSuit: string | null): number {
  const tier = card.suit === trumpSuit ? 2 : card.suit === ledSuit ? 1 : 0;
  return tier * 100 + rankValue(card) - 2;
}

/** Everything both blocks need, derived once from a `PlayInput`. */
interface Derived {
  hand: Card[];
  unseen: Card[];
  ledSuit: string | null;
  /** Seats that play after the deciding seat in this trick, in order. */
  after: number[];
  voids: Map<number, Set<string>>;
}

function derive(input: PlayInput): Derived {
  const n = input.n_players;
  const hand = input.your_hand.map(parseId);
  const gone = new Set<string>([...input.your_hand, ...input.cards_played_this_hand]);
  const unseen = buildDeck(FRENCH_52, n).filter((c) => !gone.has(cardId(c)));

  const done = input.trick_number;
  if (input.cards_played_this_hand.length !== done * n + input.current_trick.length) {
    throw new Error(
      `play-features: ${input.cards_played_this_hand.length} cards played but trick_number ${done} and ${input.current_trick.length} in the current trick`,
    );
  }
  const voids = new Map<number, Set<string>>();
  for (let s = 0; s < n; s += 1) voids.set(s, new Set());
  const scan = (plays: { seat: number; card: Card }[]) => {
    const led = plays[0].card.suit;
    for (const p of plays.slice(1)) if (p.card.suit !== led) voids.get(p.seat)?.add(led);
  };
  let leader = (input.dealer + 1) % n;
  for (let t = 0; t < done; t += 1) {
    const plays = input.cards_played_this_hand
      .slice(t * n, (t + 1) * n)
      .map((id, j) => ({ seat: (leader + j) % n, card: parseId(id) }));
    scan(plays);
    const led = plays[0].card.suit;
    let best = plays[0];
    for (const p of plays) {
      if (strength(p.card, input.trump_suit, led) > strength(best.card, input.trump_suit, led)) {
        best = p;
      }
    }
    leader = best.seat;
  }
  const trick = input.current_trick.map((p) => ({ seat: p.seat, card: parseId(p.card) }));
  if (trick.length > 0) scan(trick);
  const ledSuit = trick.length === 0 ? null : trick[0].card.suit;
  const after: number[] = [];
  for (let k = 1; k < n - trick.length; k += 1) after.push((input.seat + k) % n);
  return { hand, unseen, ledSuit, after, voids };
}

/**
 * The State block (13 features, `PLAY_STATE_FEATURE_NAMES` order): the same for every candidate.
 * `tricks_left = cards_dealt - trick_number` counts the trick in progress; `need = bid - tricks_won`.
 */
export function playStateFeatures(input: PlayInput): number[] {
  const n = input.n_players;
  const position = input.current_trick.length;
  const bid = input.bids_so_far[input.seat];
  const won = input.tricks_won_so_far[input.seat];
  let needSum = 0;
  let over = 0;
  for (let s = 0; s < n; s += 1) {
    if (s === input.seat) continue;
    const need = input.bids_so_far[s] - input.tricks_won_so_far[s];
    if (need > 0) needSum += need;
    if (need < 0) over += 1;
  }
  return [
    n,
    input.cards_dealt,
    input.trick_number,
    input.cards_dealt - input.trick_number,
    position,
    position === 0 ? 1 : 0,
    n - 1 - position,
    bid,
    won,
    bid - won,
    needSum,
    over,
    input.trump_suit === null ? 1 : 0,
  ];
}

/**
 * The Hand and Candidate blocks (4 + 12 features) for playing `card`, which must be one of
 * `input.legal_cards`. Throws `UnsupportedDeckError` for a card outside french-52.
 */
export function playCandidateFeatures(input: PlayInput, card: string): number[] {
  if (!input.legal_cards.includes(card)) {
    throw new Error(`play-features: candidate "${card}" is not among the legal cards`);
  }
  const { hand, unseen, ledSuit: playedLed, after, voids } = derive(input);
  const trump = input.trump_suit;
  const cand = parseId(card);
  const led = playedLed ?? cand.suit; // leading: the candidate's own suit is the led suit
  const rank = rankValue(cand);

  const isMaster = (c: Card, ledSuit: string): boolean => {
    const s = strength(c, trump, ledSuit);
    return unseen.every((u) => strength(u, trump, ledSuit) <= s);
  };
  let masters = 0;
  let trumps = 0;
  let ledInHand = 0;
  for (const c of hand) {
    if (c.suit === trump) trumps += 1;
    if (c.suit === led) ledInHand += 1;
    if (isMaster(c, playedLed ?? c.suit)) masters += 1;
  }

  const trick = input.current_trick.map((p) => parseId(p.card));
  let beats = 1;
  if (trick.length > 0) {
    const winner = Math.max(...trick.map((c) => strength(c, trump, led)));
    beats = strength(cand, trump, led) > winner ? 1 : 0;
  }

  // Legal cards are ranked in the context of the trick: led suit when following, none when leading.
  const legalStrengths = input.legal_cards.map((id) => strength(parseId(id), trump, playedLed));
  const mine = strength(cand, trump, playedLed);
  const isTrump = cand.suit === trump;
  const isLed = cand.suit === led;

  return [
    // Hand
    hand.length,
    trumps,
    ledInHand,
    masters,
    // Candidate
    rank,
    isTrump ? 1 : 0,
    isLed ? 1 : 0,
    !isTrump && !isLed ? 1 : 0,
    beats,
    isMaster(cand, led) ? 1 : 0,
    unseen.filter((u) => u.suit === cand.suit && rankValue(u) > rank).length,
    trump === null ? 0 : unseen.filter((u) => u.suit === trump).length,
    mine <= Math.min(...legalStrengths) ? 1 : 0,
    mine >= Math.max(...legalStrengths) ? 1 : 0,
    input.legal_cards.length,
    after.filter((s) => voids.get(s)?.has(led)).length,
  ];
}

/** The full vector (`PLAY_FEATURE_NAMES` order, 29 numbers) of playing `card`. */
export function playFeatures(input: PlayInput, card: string): number[] {
  return [...playStateFeatures(input), ...playCandidateFeatures(input, card)];
}

/**
 * Builds the `PlayInput` of the deciding seat from its view and the hand's public history, with the
 * legal cards from the engine's `legalPlays` over the seat's own hand. Throws when the view is a
 * spectator's or `knowledge.playedTricks` is `null`. Uses no other seat's cards.
 */
export function playInputFromView(view: PlayerView, knowledge: PlayKnowledge): PlayInput {
  const { playedTricks } = knowledge;
  if (playedTricks === null) {
    throw new Error('play-features: knowledge.playedTricks is null (hand has no history)');
  }
  if (view.you === null) throw new Error('play-features: view.you is null');
  const bids = view.seats.map((s) => s.bid);
  if (bids.some((b) => b === null)) throw new Error('play-features: a seat has not bid yet');
  const played = [
    ...playedTricks.flatMap((t) => t.plays.map((p) => cardId(p.card))),
    ...view.currentTrick.map((p) => cardId(p.card)),
  ];
  return {
    n_players: view.seats.length,
    cards_dealt: view.handPlan[view.handIndex],
    dealer: view.dealer,
    seat: view.you,
    trump_suit: knowledge.trumpSuit,
    your_hand: view.yourHand.map(cardId),
    bids_so_far: bids as number[],
    tricks_won_so_far: view.seats.map((s) => s.tricksWon),
    current_trick: view.currentTrick.map((p) => ({ seat: p.seat, card: cardId(p.card) })),
    cards_played_this_hand: played,
    trick_number: playedTricks.length,
    legal_cards: knowledge.legalPlays(view.yourHand, view.currentTrick).map(cardId),
  };
}
