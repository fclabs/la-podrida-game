// Importance weights and systematic resampling (spec 19 FR-1902; VC-1903, VC-1904, VC-1905 module part).
import { describe, expect, it } from 'vitest';
import { parseCard, type Card } from '@/src/domain/cards';
import { FRENCH_52, buildDeck } from '@/src/domain/decks';
import type { PlayerView, Rng, TrickPlay } from '@/src/domain/types';
import { deriveRng } from '@/src/engine/rng';
import { EPS, POOL_FACTOR, logWeight, resample, track, type Deal } from '@/src/players/tracking';
import { makeStubKnowledge } from '../support/play-knowledge';
import { recordMidHandViews } from '../support/recorded-views';

const c = (id: string): Card => parseCard(id, FRENCH_52);
const cs = (ids: string[]): Card[] => ids.map(c);
const play = (seat: number, id: string): TrickPlay => ({ seat, card: c(id) });
const deal = (hands: Record<number, string[]>): Deal => ({
  hands: new Map(Object.entries(hands).map(([s, ids]) => [Number(s), cs(ids)])),
  stock: [],
  relaxed: false,
});

function makeView(players: number, bid: number, currentTrick: TrickPlay[]): PlayerView {
  return {
    gameId: 'g',
    version: 1,
    phase: 'playing',
    you: 0,
    seats: Array.from({ length: players }, (_, seat) => ({
      seat,
      name: `P${seat}`,
      kind: 'ai' as const,
      cardCount: 3,
      bid,
      tricksWon: 0,
    })),
    handIndex: 0,
    handPlan: [5],
    dealer: 0,
    toAct: 0,
    trumpCard: null,
    trumpCardInDealerHand: false,
    yourHand: [],
    currentTrick,
    lastTrick: null,
    scoreboard: { hands: [], totals: [] },
  } as unknown as PlayerView;
}

/** An rng that counts its calls and returns a fixed `int`. */
function countingRng(intValue: number): Rng & { ints: number; shuffles: number } {
  const rng = {
    ints: 0,
    shuffles: 0,
    int() {
      rng.ints += 1;
      return intValue;
    },
    shuffle<T>(items: readonly T[]): T[] {
      rng.shuffles += 1;
      return [...items];
    },
  };
  return rng;
}

const knowledge = makeStubKnowledge({ trumpSuit: 'S' });

describe('constants', () => {
  it('EPS = 0.15 and POOL_FACTOR = 4', () => {
    expect(EPS).toBe(0.15);
    expect(POOL_FACTOR).toBe(4);
  });
});

describe('VC-1903 logWeight', () => {
  it('no observed opponent plays: log-weight 0 and equal normalized weights', () => {
    // Only the deciding seat has played; seat 0's plays are skipped.
    const view = makeView(3, 5, [play(0, '7D')]);
    const a = deal({ 1: ['AC', '2C', '3C'], 2: ['KD', 'QD', 'JD'] });
    const b = deal({ 1: ['2H', '3H', '4H'], 2: ['KC', 'QC', 'JC'] });
    expect(logWeight(a, view, knowledge, EPS)).toBe(0);
    expect(logWeight(b, view, knowledge, EPS)).toBe(0);
    const out = resample([a, b], [0, 0], 2, countingRng(0));
    expect(out.ess).toBeCloseTo(2, 12);
  });

  it('ratio of a play equal to c* vs not equal is (1-EPS+EPS/L)/(EPS/L)', () => {
    // Seat 1 leads KD with bid 5 and 3 cards (need >= r): c* is its strongest card.
    const view = makeView(3, 5, [play(1, 'KD')]);
    const hit = deal({ 1: ['2C', '3C'], 2: ['4H', '5H', '6H'] }); // hand KD,2C,3C -> c* = KD
    const miss = deal({ 1: ['AC', '3C'], 2: ['4H', '5H', '6H'] }); // hand KD,AC,3C -> c* = AC
    const L = 3;
    const ratio = Math.exp(
      logWeight(hit, view, knowledge, EPS) - logWeight(miss, view, knowledge, EPS),
    );
    expect(Math.abs(ratio - (1 - EPS + EPS / L) / (EPS / L))).toBeLessThan(1e-12);
  });

  it('changing a seat that played nothing leaves the weight unchanged (BR-1904 scope)', () => {
    const view = makeView(3, 5, [play(1, 'KD')]);
    const a = deal({ 1: ['2C', '3C'], 2: ['4H', '5H', '6H'] });
    const b = deal({ 1: ['2C', '3C'], 2: ['AS', 'KS', 'QS'] });
    expect(logWeight(a, view, knowledge, EPS)).toBe(logWeight(b, view, knowledge, EPS));
  });

  it('uses completed tricks: the hand is rebuilt with the cards played from that trick on', () => {
    // Seat 1 plays 2C in trick 0 and AC in the current trick; it now holds 3C. Bid 5 (need >= r):
    // trick 0 hand [3C,2C,AC] -> c* = AC, play 2C is a miss, |legal| = 3;
    // current hand [3C,AC] -> c* = AC, play AC is a hit, |legal| = 2.
    const k = makeStubKnowledge({
      trumpSuit: 'S',
      playedTricks: [{ winner: 2, plays: [play(1, '2C'), play(0, '3D')] }],
    });
    const view = makeView(3, 5, [play(1, 'AC')]);
    const d = deal({ 1: ['3C'], 2: ['4H', '5H', '6H'] });
    const expected = Math.log(EPS / 3) + Math.log(1 - EPS + EPS / 2);
    expect(logWeight(d, view, k, EPS)).toBeCloseTo(expected, 12);
  });
});

describe('VC-1904 numerics and resampling', () => {
  it('a 6-player fixture with >= 100 observed opponent plays gives finite weights, best relative weight 1', () => {
    // Synthetic history (a real 6-player hand has at most 8 tricks): 24 tricks of 6 plays, every
    // seat cycling through the deck, so 24 * 5 = 120 observed opponent plays.
    const deck = buildDeck(FRENCH_52, 6);
    const tricks = Array.from({ length: 24 }, (_, t) => ({
      winner: t % 6,
      plays: Array.from({ length: 6 }, (_, p) => ({
        seat: (t + p) % 6,
        card: deck[(t * 6 + p) % deck.length],
      })),
    }));
    const k = makeStubKnowledge({ trumpSuit: 'S', playedTricks: tricks });
    const view = makeView(6, 3, []);
    const mk = (shift: number): Deal => ({
      hands: new Map(
        [1, 2, 3, 4, 5].map((seat) => [
          seat,
          [deck[(seat + shift) % deck.length], deck[(seat * 3 + shift) % deck.length]],
        ]),
      ),
      stock: [],
      relaxed: false,
    });
    const proposals = [0, 1, 2, 3, 4, 5, 6, 7].map(mk);
    const lw = proposals.map((d) => logWeight(d, view, k, EPS));
    expect(lw.every(Number.isFinite)).toBe(true);
    expect(Math.min(...lw)).toBeLessThan(-100); // raw weights would underflow without the max shift
    const max = Math.max(...lw);
    const rel = lw.map((x) => Math.exp(x - max));
    expect(Math.max(...rel)).toBe(1);
    expect(rel.every((x) => Number.isFinite(x) && x >= 0)).toBe(true);
    const out = resample(proposals, lw, 8, deriveRng('w-1'));
    expect(out.deals).toHaveLength(8);
    expect(Number.isFinite(out.ess)).toBe(true);
    expect(out.ess).toBeGreaterThanOrEqual(1);
    expect(out.ess).toBeLessThanOrEqual(8 + 1e-9);
  });

  it('extreme log-weight gaps give no NaN', () => {
    const ds = [deal({ 1: ['2C'] }), deal({ 1: ['3C'] })];
    const out = resample(ds, [-5000, -9000], 4, countingRng(7));
    expect(out.deals.every((d) => d === ds[0])).toBe(true);
    expect(out.ess).toBeCloseTo(1, 12);
  });

  it('hand-computed cumulative fixture: points are (u+i)/K', () => {
    const ds = ['2C', '3C', '4C', '5C'].map((id) => deal({ 1: [id] }));
    // weights 1:2:3:4 -> normalized .1 .2 .3 .4, cumulative .1 .3 .6 1.0
    const lw = [1, 2, 3, 4].map(Math.log);
    const rng = countingRng(2 ** 29); // u = 0.5; points .125 .375 .625 .875
    const out = resample(ds, lw, 4, rng);
    expect(out.deals).toEqual([ds[1], ds[2], ds[3], ds[3]]);
    expect(out.ess).toBeCloseTo(1 / 0.3, 12);
    // u = 0 (first point exactly 0 selects the first proposal), 5 points .0 .2 .4 .6 .8
    const out2 = resample(ds, lw, 5, countingRng(0));
    expect(out2.deals).toEqual([ds[0], ds[1], ds[2], ds[2], ds[3]]);
  });

  it('one dominant proposal returns K copies of it', () => {
    const ds = ['2C', '3C', '4C', '5C'].map((id) => deal({ 1: [id] }));
    const out = resample(ds, [-2000, 0, -2000, -2000], 8, deriveRng('dom'));
    expect(out.deals).toHaveLength(8);
    expect(out.deals.every((d) => d === ds[1])).toBe(true);
    expect(out.ess).toBeCloseTo(1, 12);
  });

  it('equal weights over M = POOL_FACTOR * K select every POOL_FACTOR-th-ish proposal in order', () => {
    const k = 4;
    const ds = Array.from({ length: POOL_FACTOR * k }, (_, i) => deal({ 1: [`${(i % 9) + 2}S`] }));
    const out = resample(
      ds,
      ds.map(() => 0),
      k,
      countingRng(0),
    );
    expect(out.ess).toBeCloseTo(ds.length, 9);
    expect(out.deals.map((d) => ds.indexOf(d))).toEqual([0, 3, 7, 11]);
  });

  it('real recorded decisions give finite log-weights and a valid resample', () => {
    for (const { view, knowledge: kn } of recordMidHandViews(6, 'weights')) {
      const tracker = track(view, kn);
      const rng = deriveRng('real');
      const pool = Array.from({ length: 8 }, () => tracker.sample(rng));
      const lw = pool.map((d) => logWeight(d, view, kn, EPS));
      expect(lw.every((x) => Number.isFinite(x) && x < 0)).toBe(true);
      const out = resample(pool, lw, 2, rng);
      expect(out.deals).toHaveLength(2);
      expect(out.ess).toBeGreaterThanOrEqual(1 - 1e-9);
    }
  });
});

describe('VC-1905 (module) rng use and determinism', () => {
  it('logWeight reads no rng; resample reads exactly one int and no shuffle', () => {
    const view = makeView(3, 5, [play(1, 'KD')]);
    const ds = [deal({ 1: ['2C', '3C'], 2: ['4H'] }), deal({ 1: ['AC', '3C'], 2: ['4H'] })];
    const lw = ds.map((d) => logWeight(d, view, knowledge, EPS)); // takes no rng at all
    const rng = countingRng(123);
    resample(ds, lw, 6, rng);
    expect(rng.ints).toBe(1);
    expect(rng.shuffles).toBe(0);
  });

  it('the same seed gives identical output', () => {
    const ds = ['2C', '3C', '4C', '5C', '6C'].map((id) => deal({ 1: [id] }));
    const lw = [0, -0.5, -1, -0.2, -3];
    const a = resample(ds, lw, 7, deriveRng('same'));
    const b = resample(ds, lw, 7, deriveRng('same'));
    expect(a.deals.map((d) => ds.indexOf(d))).toEqual(b.deals.map((d) => ds.indexOf(d)));
    expect(a.ess).toBe(b.ess);
  });
});
