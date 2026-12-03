// Writes tests/fixtures/bid-q4-features.json (spec 18 FR-1803): real bid situations from seeded
// `argentina-fidepo` games of 3..6 players, each with its `BidInput`, a candidate bid and the
// expected 49 numbers (`bidFeaturesV3` then `bidCandidateFeaturesV3`).
// Usage: pnpm tsx scripts/make-bid-q4-fixture.ts   (deterministic: two runs write identical bytes)
import { writeFileSync } from 'node:fs';
import { cardId } from '@/src/domain/cards';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import type { BidInput } from '@/src/players/features/bid-features';
import {
  FEATURES_V3_VERSION,
  FEATURE_NAMES_V3,
  bidCandidateFeaturesV3,
  bidFeaturesV3,
} from '@/src/players/features/bid-features-v3';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';

const PLAYER_COUNTS = [3, 4, 5, 6];
const GAMES = 4;
const ROWS_PER_COUNT = 60;
const OUT = 'tests/fixtures/bid-q4-features.json';

/** The `BidInput` of a bid decision (the same fields the dataset's decision rows carry). */
function inputOf(view: PlayerView): BidInput {
  if (view.dealer === null || view.you === null) throw new Error('bid decision without a seat');
  return {
    n_players: view.seats.length,
    cards_dealt: view.handPlan[view.handIndex],
    dealer: view.dealer,
    seat: view.you,
    trump_card: view.trumpCard === null ? null : cardId(view.trumpCard),
    your_hand: view.yourHand.map(cardId),
    bids_so_far: view.seats.map((s) => s.bid),
  };
}

function collect(players: number): BidInput[] {
  const inputs: BidInput[] = [];
  const base = getStrategy('baseline-v1');
  const spy: AIStrategy = {
    name: base.name,
    choose(view: PlayerView, moves: LegalMove[], rng: Rng): LegalMove {
      if (moves[0]?.move.type === 'bid') inputs.push(inputOf(view));
      return base.choose(view, moves, rng);
    },
  };
  for (let g = 0; g < GAMES; g++) {
    const seed = `bidq4fix-${players}-${g}`;
    const seats: SeatInfo[] = Array.from({ length: players }, (_, k) => ({
      seat: k,
      playerId: `ai-${k}`,
      name: `ai-${k}`,
      kind: 'ai' as const,
      strategy: 'baseline-v1',
    }));
    const initial = createGame({
      gameId: seed,
      rules: getPreset('argentina-fidepo'),
      seats,
      seed,
    }).state;
    runAiLoop(
      initial,
      initial.seats.map((s) => createAiPlayer(s.seat, s.name, spy)),
    );
  }
  return inputs;
}

const rows = PLAYER_COUNTS.flatMap((players) => {
  const all = collect(players);
  // Fixed stride over all situations, so hand sizes, no-trump hands, first bidders and dealers appear.
  return Array.from({ length: ROWS_PER_COUNT }, (_, i) => {
    const input = all[Math.floor((i * all.length) / ROWS_PER_COUNT)];
    const bid = i % (input.cards_dealt + 1);
    const x = bidFeaturesV3(input);
    return { input, bid, x: [...x, ...bidCandidateFeaturesV3(x, bid)] };
  });
});
const json = {
  features_version: FEATURES_V3_VERSION,
  names: [...FEATURE_NAMES_V3],
  rows,
};
writeFileSync(OUT, `${JSON.stringify(json, null, 1)}\n`);
console.log(`wrote ${OUT}: ${rows.length} rows`);
