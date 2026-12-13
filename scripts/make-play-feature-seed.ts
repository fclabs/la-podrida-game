// Writes the scratch parity file .data/play-feature-seed.json (spec 20 FR-2010, VC-2004): seeded
// `argentina-fidepo` games of 3..6 players played by `random+to-bid-v1` (cheap), and at every play
// decision with at least two legal moves one entry per legal card:
//   { input: PlayInput, row: dataset-style columns, cards: [{ card, features }] }
// (`features` = playFeatures(input, card)). Every STRIDE-th such decision is kept (default 10) so
// the file stays small. `row` carries the recorded `decisions` columns (`trump_card`, `legal_move_ids` with the `play:`
// prefix, ...) so Python can check its row-to-input mapping against `input` too.
// Usage: pnpm tsx scripts/make-play-feature-seed.ts [--games-per-count 75] [--stride 10] [--out .data/play-feature-seed.json]
// Deterministic (seeded). The file is git-ignored scratch; the committed cross-check is the fixture
// of Iteration 8/12.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { cardId } from '@/src/domain/cards';
import { getPreset } from '@/src/domain/presets';
import type { LegalMove, PlayerView, PlayKnowledge, Rng, SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import {
  PLAY_FEATURES_VERSION,
  PLAY_FEATURE_NAMES,
  playFeatures,
  playInputFromView,
} from '@/src/players/features/play-features';
import type { AIStrategy } from '@/src/players/player';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';

const PLAYER_COUNTS = [3, 4, 5, 6];

function option(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i >= 0 && i + 1 < process.argv.length ? process.argv[i + 1] : fallback;
}
const GAMES_PER_COUNT = Number(option('--games-per-count', '75'));
const STRIDE = Number(option('--stride', '10'));
const OUT = option('--out', '.data/play-feature-seed.json');

interface Entry {
  input: unknown;
  row: unknown;
  cards: { card: string; features: number[] }[];
}

let seen = 0;

function collect(players: number, entries: Entry[]): void {
  const base = getStrategy('random+to-bid-v1');
  const spy: AIStrategy = {
    name: base.name,
    choose(view: PlayerView, moves: LegalMove[], rng: Rng, knowledge?: PlayKnowledge): LegalMove {
      if (
        moves[0]?.move.type === 'play' &&
        moves.length >= 2 &&
        knowledge &&
        seen++ % STRIDE === 0
      ) {
        const input = playInputFromView(view, knowledge);
        const row = {
          cards_dealt: input.cards_dealt,
          dealer: input.dealer,
          seat: input.seat,
          trump_card: view.trumpCard === null ? null : cardId(view.trumpCard),
          your_hand: input.your_hand,
          bids_so_far: input.bids_so_far,
          tricks_won_so_far: input.tricks_won_so_far,
          current_trick: input.current_trick,
          cards_played_this_hand: input.cards_played_this_hand,
          trick_number: input.trick_number,
          legal_move_ids: moves.map((m) => m.id),
        };
        const cards = input.legal_cards.map((card) => ({
          card,
          features: playFeatures(input, card),
        }));
        entries.push({ input, row, cards });
      }
      return base.choose(view, moves, rng, knowledge);
    },
  };
  for (let g = 0; g < GAMES_PER_COUNT; g++) {
    const seed = `playseed-${players}-${g}`;
    const seats: SeatInfo[] = Array.from({ length: players }, (_, k) => ({
      seat: k,
      playerId: `ai-${k}`,
      name: `ai-${k}`,
      kind: 'ai' as const,
      strategy: 'random+to-bid-v1',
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
}

const entries: Entry[] = [];
for (const players of PLAYER_COUNTS) collect(players, entries);
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  JSON.stringify({
    features_version: PLAY_FEATURES_VERSION,
    names: [...PLAY_FEATURE_NAMES],
    entries,
  }),
);
const vectors = entries.reduce((sum, e) => sum + e.cards.length, 0);
console.log(`wrote ${OUT}: ${entries.length} decisions, ${vectors} vectors`);
