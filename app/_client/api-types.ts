import type { PlayerUpdate } from '@/src/domain/types';

// Spec 08 response shapes, typed locally: the UI may not import `app/api/_lib` (BR-902).

export interface PresetEntry {
  id: string;
  name: string;
  description: string;
  players: { min: number; max: number };
  deck: string;
}

/** `GET /api/presets` 200 body. */
export interface PresetsBody {
  defaultPresetId: string;
  presets: PresetEntry[];
}

/** `POST /api/games` request body. */
export interface CreateGameRequest {
  humanName: string;
  aiCount: number;
  rulesPreset?: string;
}

/** `POST /api/games` 201 body. */
export interface CreateGameBody {
  gameId: string;
  seat: number;
  seatToken: string;
  update: PlayerUpdate;
}

/** `POST /api/games/{id}/moves` request body (FR-935). */
export interface MoveRequest {
  version: number;
  moveId: string;
  clientRequestId: string;
}

/** Error body of every non-2xx response; a 409 also carries `update`. */
export interface ErrorBody {
  error: { code: string; message: string };
  update?: PlayerUpdate;
}

/** One player's (or AI strategy's) numbers in `GET /api/stats`. Mirrors `src/stats/aggregate.ts`. */
export interface PlayerStatsBody {
  key: string;
  name: string;
  kind: 'human' | 'ai';
  games: number;
  wins: number;
  winRate: number | null;
  avgPlace: number | null;
  avgScore: number | null;
  bestScore: number | null;
  worstScore: number | null;
  hands: number;
  handsMade: number;
  handsMissed: number;
  madeRate: number | null;
  tricksWon: number;
  tricksBid: number;
  tricksMissed: number;
  avgMiss: number | null;
  overMisses: number;
  underMisses: number;
  avgBid: number | null;
  avgTricksVsBid: number | null;
  zeroBids: number;
  zeroBidsMade: number;
  maxBid: number;
  bestHandPoints: number | null;
  longestMadeStreak: number;
  longestMissStreak: number;
  byBid: { bid: number; hands: number; made: number }[];
  lastPlayedAt: string;
}

/** `GET /api/stats` 200 body. */
export interface StatsBody {
  totals: { games: number; hands: number; tricks: number; madeRate: number | null; humans: number };
  players: PlayerStatsBody[];
  ais: PlayerStatsBody[];
}
