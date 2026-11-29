// Writes tests/fixtures/bid-features.json (spec 15 FR-1533): 200 bid situations from a seeded
// 10-game, 5-player `baseline-v1` run, each with its `BidInput` and the expected 29 features.
// Usage: pnpm tsx scripts/make-bid-fixtures.ts   (deterministic: two runs write identical bytes)
import { writeFileSync } from 'node:fs';
import { cardId } from '@/src/domain/cards';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import {
  type BidInput,
  FEATURES_VERSION,
  FEATURE_NAMES,
  bidFeatures,
} from '@/src/players/features/bid-features';
import { createAiPlayer } from '@/src/players/ai-player';
import type { AIStrategy } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';

const GAMES = 10;
const PLAYERS = 5;
const ROWS = 200;
const OUT = 'tests/fixtures/bid-features.json';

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

function collect(): BidInput[] {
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
    const seed = `bidfix-${g}`;
    const seats: SeatInfo[] = Array.from({ length: PLAYERS }, (_, k) => ({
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
    const players = initial.seats.map((s) => createAiPlayer(s.seat, s.name, spy));
    runAiLoop(initial, players);
  }
  return inputs;
}

const all = collect();
// Fixed stride over all situations, so hand sizes, no-trump hands and dealer rows are all covered.
const rows = Array.from({ length: ROWS }, (_, i) => {
  const input = all[Math.floor((i * all.length) / ROWS)];
  return { input, features: bidFeatures(input) };
});
const json = {
  features_version: FEATURES_VERSION,
  feature_names: [...FEATURE_NAMES],
  rows,
};
writeFileSync(OUT, `${JSON.stringify(json, null, 1)}\n`);
console.log(`wrote ${OUT}: ${rows.length} rows of ${all.length} situations`);
