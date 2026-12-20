// Fills a local file store with synthetic finished-game statistics so `/stats` has something to
// show (`pnpm seed-stats [games]`, default 40). Development only: it needs FILE_STORE_DIR set to a
// directory you can throw away (the default store directory is refused, as it may hold real games). Safe
// to re-run: records are create-only, so existing ones are left alone.
import { getConfig } from '@/src/config';
import { FileObjectStore } from '@/src/storage/file-store';
import { StatsManager } from '@/src/state/stats-manager';
import { computeGameStats } from '@/src/stats/game-stats';

const config = getConfig();
if (
  config.storageDriver !== 'file' ||
  process.env.FILE_STORE_DIR === undefined ||
  process.env.FILE_STORE_DIR === ''
) {
  console.error('seed-stats: set STORAGE_DRIVER=file and FILE_STORE_DIR to a scratch directory');
  process.exit(2);
}
const games = Number(process.argv[2] ?? 40);
if (!Number.isInteger(games) || games < 1 || games > 676) {
  console.error('seed-stats: games must be an integer between 1 and 676');
  process.exit(2);
}

const stats = new StatsManager(new FileObjectStore(config.fileStoreDir));

// Deterministic pseudo-random numbers, so the same run always gives the same page.
let seed = 7;
const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = (): number =>
  Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random());

const letter = (n: number): string => String.fromCharCode(97 + n);
let written = 0;
for (let g = 0; g < games; g++) {
  // The human averages lower than the two AIs, with a spread, so the curves differ.
  const totals = [90 + 35 * gauss(), 130 + 30 * gauss(), 130 + 30 * gauss()].map(Math.round);
  const order = [0, 1, 2].sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0));
  const ranking = order.map((seat, i) => ({ seat, total: totals[seat] ?? 0, place: i + 1 }));
  const hands = [0, 1, 2].map((handIndex) => ({
    handIndex,
    perSeat: [0, 1, 2].map((seat) => {
      const bid = Math.floor(random() * 3);
      const tricks = random() < 0.5 ? bid : Math.floor(random() * 3);
      const made = bid === tricks;
      return { seat, bid, tricks, made, points: made ? 10 + bid : -Math.abs(bid - tricks) };
    }),
  }));
  const record = computeGameStats({
    // Game ids are 26 characters of a-z2-7.
    gameId: `${'a'.repeat(24)}${letter(Math.floor(g / 26))}${letter(g % 26)}`,
    presetId: 'argentina-fidepo',
    playedAt: new Date(Date.UTC(2026, 0, 1, 0, g)).toISOString(),
    seats: [
      { seat: 0, playerId: 'human-0', name: g % 2 === 0 ? 'Ana' : 'Fede', kind: 'human' },
      { seat: 1, playerId: 'ai-1', name: 'Bot 1', kind: 'ai', strategy: 'seeded-a' },
      { seat: 2, playerId: 'ai-2', name: 'Bot 2', kind: 'ai', strategy: 'seeded-b' },
    ],
    scoreboard: { hands, totals, madeCount: [0, 0, 0], missedCount: [0, 0, 0], ranking },
  });
  if (await stats.record(record)) written++;
}
console.log(JSON.stringify({ written, total: games }));
