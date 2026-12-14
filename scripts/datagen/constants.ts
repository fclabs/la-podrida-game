// Constants of the data generator (spec 12): versions and the defaults of FR-1203.
export const SCHEMA_VERSION = 2;
export const GENERATOR_VERSION = 4;

export const DEFAULT_OUT = '.data/datasets';
export const DEFAULT_GAMES = 1000;
export const DEFAULT_SHARD_SIZE = 1000;
export const DEFAULT_REPLAY_EVERY = 100;
export const DEFAULT_STRATEGY = 'random';
export const DEFAULT_RECORD = 'all';
export const RECORD_MODES = ['all', 'bids', 'plays'] as const;
export type RecordMode = (typeof RECORD_MODES)[number];
