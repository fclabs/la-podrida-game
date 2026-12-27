import type { SeatInfo } from '@/src/domain/types';
import { createAiPlayer } from './ai-player';
import { createHumanPlayer } from './human-player';
import bidQV2 from './models/bid-q-v2.json';
import bidQV3 from './models/bid-q-v3.json';
import bidQV4 from './models/bid-q-v4.json';
import bidQV5P3 from './models/bid-q-v5-3p.json';
import bidQV5P4 from './models/bid-q-v5-4p.json';
import bidQV5P5 from './models/bid-q-v5-5p.json';
import bidQV5P6 from './models/bid-q-v5-6p.json';
import bidTreeV1 from './models/bid-tree-v1.json';
import playNotrumpV1 from './models/play-notrump-v1.json';
import playSingleV1 from './models/play-single-v1.json';
import playTrumpV1 from './models/play-trump-v1.json';
import { parseBidQModel } from './models/bid-q-model';
import { parseBidQ4Model } from './models/bid-q4-model';
import { parseBidTreeModel } from './models/bid-tree-model';
import { parsePlayModel } from './models/play-model';
import type { AIStrategy, Player, PlayPolicy } from './player';
import { planPlayPolicy } from './policies/plan-play';
import { createPlanPlayExplorePolicy } from './policies/plan-play-explore';
import { planPlayV2Policy } from './policies/plan-play-v2';
import { planPlayV3Policy } from './policies/plan-play-v3';
import { createSinglePlayPolicy, createSplitPlayPolicy } from './policies/split-play';
import { toBidPolicy } from './policies/to-bid';
import { baselineStrategy, baselineToBidStrategy } from './strategies/baseline';
import { randomStrategy } from './strategies/random';
import { createExploreBidStrategy } from './strategies/explore-bid';
import { createQExploreBidStrategy } from './strategies/explore-q-bid';
import { createQ4BidStrategy } from './strategies/q4-bid';
import { createQBidByCountStrategy, createQBidStrategy } from './strategies/q-bid';
import { createTreeBidStrategy } from './strategies/tree-bid';

const bidTreeModel = parseBidTreeModel(bidTreeV1);
const treeBidStrategy = createTreeBidStrategy(bidTreeModel);
const qBidStrategy = createQBidStrategy(parseBidQModel(bidQV2));
const qBidV3Strategy = createQBidStrategy(parseBidQModel(bidQV3), 'tree-bid-v3');
const qBidV4Strategy = createQ4BidStrategy(parseBidQ4Model(bidQV4), 'tree-bid-v4');
const qBidV5Strategy = createQBidByCountStrategy(
  {
    3: parseBidQModel(bidQV5P3),
    4: parseBidQModel(bidQV5P4),
    5: parseBidQModel(bidQV5P5),
    6: parseBidQModel(bidQV5P6),
  },
  'tree-bid-v5',
);
// Hybrid: the per-count v5 models where they beat v3 in play (3 and 4 players), v3 elsewhere.
const qBidV5HybridStrategy = createQBidByCountStrategy(
  {
    3: parseBidQModel(bidQV5P3),
    4: parseBidQModel(bidQV5P4),
    5: parseBidQModel(bidQV3),
    6: parseBidQModel(bidQV3),
  },
  'tree-bid-v5-hybrid',
);
const exploreBidStrategy = createExploreBidStrategy(bidTreeModel);
const qExploreBidStrategy = createQExploreBidStrategy(qBidStrategy);
const qExploreBidV3Strategy = createQExploreBidStrategy(qBidV3Strategy, 'tree-bid-v3-explore');

/** Registered strategies by name. A `Map`, so inherited names such as `'constructor'` are never found. */
const STRATEGIES: ReadonlyMap<string, AIStrategy> = new Map([
  [randomStrategy.name, randomStrategy],
  [baselineStrategy.name, baselineStrategy],
  [baselineToBidStrategy.name, baselineToBidStrategy],
  [treeBidStrategy.name, treeBidStrategy],
  [exploreBidStrategy.name, exploreBidStrategy],
  [qBidStrategy.name, qBidStrategy],
  [qExploreBidStrategy.name, qExploreBidStrategy],
  [qBidV3Strategy.name, qBidV3Strategy],
  [qExploreBidV3Strategy.name, qExploreBidV3Strategy],
  [qBidV4Strategy.name, qBidV4Strategy],
  [qBidV5Strategy.name, qBidV5Strategy],
  [qBidV5HybridStrategy.name, qBidV5HybridStrategy],
]);

/** The registered strategy names (FR-404). Frozen. */
export const STRATEGY_NAMES: readonly string[] = Object.freeze([...STRATEGIES.keys()]);

/** Registered card-play policies by name (spec 17). */
const planPlayExplorePolicy = createPlanPlayExplorePolicy();
const splitPlayPolicy = createSplitPlayPolicy({
  trump: parsePlayModel(playTrumpV1),
  notrump: parsePlayModel(playNotrumpV1),
});
const singlePlayPolicy = createSinglePlayPolicy({ single: parsePlayModel(playSingleV1) });
const PLAY_POLICIES: ReadonlyMap<string, PlayPolicy> = new Map([
  [toBidPolicy.name, toBidPolicy],
  [planPlayPolicy.name, planPlayPolicy],
  [planPlayV2Policy.name, planPlayV2Policy],
  [planPlayV3Policy.name, planPlayV3Policy],
  [planPlayExplorePolicy.name, planPlayExplorePolicy],
  [splitPlayPolicy.name, splitPlayPolicy],
  [singlePlayPolicy.name, singlePlayPolicy],
]);

/** The registered play-policy names (FR-1712). Frozen. */
export const PLAY_POLICY_NAMES: readonly string[] = Object.freeze([...PLAY_POLICIES.keys()]);

/** Thrown by `getStrategy` (and `createPlayers`) for a strategy name that is not registered. */
export class UnknownStrategyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnknownStrategyError';
  }
}

/** Returns the play policy registered as `name`; throws `UnknownStrategyError` (message has the name). */
export function getPlayPolicy(name: string): PlayPolicy {
  const policy = PLAY_POLICIES.get(name);
  if (policy === undefined) {
    throw new UnknownStrategyError(
      `Unknown play policy "${name}" (known: ${PLAY_POLICY_NAMES.join(', ')})`,
    );
  }
  return policy;
}

/** `<A>+<P>` (FR-1710, FR-1711): bidding decisions go to `<A>`, every other decision to `<P>`. */
function composeStrategy(name: string): AIStrategy {
  const parts = name.split('+');
  if (parts.length !== 2 || parts[0] === '' || parts[1] === '') {
    throw new UnknownStrategyError(
      `Unknown AI strategy "${name}" (a composite is "<bid strategy>+<play policy>")`,
    );
  }
  const [left, right] = parts;
  const bid = STRATEGIES.get(left);
  if (bid === undefined) {
    throw new UnknownStrategyError(
      `Unknown AI strategy "${name}": "${left}" is not a bid strategy (known: ${STRATEGY_NAMES.join(', ')})`,
    );
  }
  const play = PLAY_POLICIES.get(right);
  if (play === undefined) {
    throw new UnknownStrategyError(
      `Unknown AI strategy "${name}": "${right}" is not a play policy (known: ${PLAY_POLICY_NAMES.join(', ')})`,
    );
  }
  return {
    name,
    choose(view, moves, rng, knowledge) {
      if (moves.length > 0 && moves[0].move.type === 'bid') {
        return bid.choose(view, moves, rng, knowledge);
      }
      if (knowledge === undefined) {
        throw new Error(`Strategy "${name}" needs PlayKnowledge for a playing decision`);
      }
      return play.choose(view, moves, rng, knowledge);
    },
  };
}

/** Composite strategies already built, so `getStrategy` returns the same object for a name. */
const COMPOSITES = new Map<string, AIStrategy>();

/**
 * Returns the strategy registered as `name` (FR-404), or the composite `<bid>+<play>` (spec 17
 * FR-1710). `undefined` or `''` returns `randomStrategy`; any other unknown or malformed name
 * throws `UnknownStrategyError` (message contains the name).
 */
export function getStrategy(name: string | undefined): AIStrategy {
  if (name === undefined || name === '') return randomStrategy;
  const strategy = STRATEGIES.get(name);
  if (strategy !== undefined) return strategy;
  if (name.includes('+')) {
    let composite = COMPOSITES.get(name);
    if (composite === undefined) {
      composite = composeStrategy(name);
      COMPOSITES.set(name, composite);
    }
    return composite;
  }
  throw new UnknownStrategyError(
    `Unknown AI strategy "${name}" (known: ${STRATEGY_NAMES.join(', ')})`,
  );
}

/**
 * Builds one player per seat, in the order of `seats` (a game's seats are in seat order) (FR-405):
 * a human player for `kind: 'human'`, an AI player with `getStrategy(strategy)` for `kind: 'ai'`.
 * Throws `UnknownStrategyError` for an unregistered strategy name.
 */
export function createPlayers(seats: readonly SeatInfo[]): Player[] {
  return seats.map((info) =>
    info.kind === 'human'
      ? createHumanPlayer(info.seat, info.name)
      : createAiPlayer(info.seat, info.name, getStrategy(info.strategy)),
  );
}
