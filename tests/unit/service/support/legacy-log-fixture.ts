// A stored event log as written before spec 15: a real game's commits with every `leader` key
// removed from `card-played` events (VC-1518). Tests may import any layer.
import type { Commit, GameMeta } from '@/src/state/schemas';
import { buildStoredChain } from './replay-fixtures';

/** Removes `leader` from every `card-played` event of the JSON form of `commit`. */
export function stripLeader(commit: Commit): unknown {
  const json = JSON.parse(JSON.stringify(commit)) as { events: Record<string, unknown>[] };
  for (const event of json.events) {
    if (event.type === 'card-played') delete event.leader;
  }
  return json;
}

/** A real game played to `game-over` (default seed) whose stored commits carry no `leader`. */
export function buildLegacyLog(seed = 'legacy-seed'): {
  meta: GameMeta;
  commits: unknown[];
  withLeader: Commit[];
} {
  const { meta, commits } = buildStoredChain({ seed });
  return { meta, commits: commits.map(stripLeader), withLeader: commits };
}
