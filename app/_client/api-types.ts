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

/** One group's numbers (all humans, or all AIs) in `GET /api/stats`. Mirrors `src/stats/aggregate.ts`. */
export interface GroupStatsBody {
  seats: number;
  wins: number;
  winRate: number | null;
  avgScore: number | null;
  bestScore: number | null;
  madeRate: number | null;
  avgMiss: number | null;
  scoreMean: number | null;
  scoreSd: number | null;
  latestScores: number[];
}

/** One AI strategy's final scores in `GET /api/stats`. */
export interface ModelStatsBody {
  strategy: string;
  seats: number;
  scoreMean: number | null;
  scoreSd: number | null;
}

/** `GET /api/stats` 200 body. */
export interface StatsBody {
  /** Player count of the games covered; `null` when no game has finished. */
  players: number | null;
  totals: { games: number; hands: number };
  /** Fit of every seat's final score: the curve. */
  scores: { scoreMean: number | null; scoreSd: number | null };
  human: GroupStatsBody;
  ai: GroupStatsBody;
  models: ModelStatsBody[];
}
