// BR-1802 / VC-1819: the v1-v3 model files and fixtures are frozen, and `tree-bid-v3+plan-play-v1`
// plays move-for-move as it did when spec 18 started.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getPreset } from '@/src/domain/presets';
import type { SeatInfo } from '@/src/domain/types';
import { createGame } from '@/src/engine/engine';
import { createAiPlayer } from '@/src/players/ai-player';
import { getStrategy } from '@/src/players/registry';
import { runAiLoop } from '@/src/service/ai-loop';
import { recordingStrategy } from '../support/record-decisions';

const FILE_HASHES: Record<string, string> = {
  'src/players/models/bid-tree-v1.json':
    '3070e080ca0af7131daea56ac38726c64b8f109b6236fc7d2c619311e3909834',
  'src/players/models/bid-q-v2.json':
    'ed50b174aca070dfbb83280214c612b68cbf9848ee1850539d836bc6c13f9f7f',
  'src/players/models/bid-q-v3.json':
    '0a9e7d8704f58bc484e021d036e6ebca7ff76981e7a8b4779170b799409f935a',
  'tests/fixtures/bid-q-predictions.json':
    '7e949f6552888eb04ba1d87da5d429d64821ac0d2c637fb06e7c5116630f5ce6',
  'tests/fixtures/bid-q-v3-predictions.json':
    '9af7687b37761a6e3e816fec3103d3c1d6da107fc57cb9ab1b2e426dbaf90321',
  'tests/fixtures/bid-tree-predictions.json':
    '9321b27527b8ff3e9fc130df8172f0b0d495516843f54a849da26286d4853588',
  'tests/fixtures/bid-features.json':
    '67e87044a028d57d2be419e4ff2870745f61728e30b12e046334b1e645f107b4',
  // Spec 20 (BR-2001): the released play models are frozen too.
  'src/players/models/play-trump-v1.json':
    'ef31ee7147abd32a6f6714db0715a2961ddd00d9b77676a6750ce2957396488c',
  'src/players/models/play-notrump-v1.json':
    '589cfa52b73f2aac67921f1fc6cae6645b71947f629a141d8831cb7e5f9b4123',
  'src/players/models/play-single-v1.json':
    '24cbcb7b20431a87ab9c4165cefd0da06a22a5c919b644b815f78a697dea2536',
};

const sha256 = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');

describe('frozen v1-v3 and play-v1 files', () => {
  for (const [path, hash] of Object.entries(FILE_HASHES)) {
    it(`${path} is byte-identical`, () => {
      expect(sha256(readFileSync(path))).toBe(hash);
    });
  }
});

/** SHA-256 of the chosen move ids (joined by `,`) of 20 seeded games, recorded before spec 18's strategy code. */
const TRANSCRIPTS: string[] = [
  'd56c749b78d0d6fefc9535bc05246fe79aeb080133ca1376ca47bc1d3bef4b88',
  '82708aed1c88df800a9fe33a3ab4655c5cdfd17efbd7b793ce8d595175c641b4',
  'ba7b8e01652a4692cb0d9c87bb8097cfd608660d3424cd1ec8e2d330f0e1e236',
  '5ddc998050bfaa7a6651e5dd14d7be5470eb12d823baa996c7dd841453760820',
  '8fca85c5c3c007275c086b5f0bc2ead7cf94d3299f675f15a77d75bfa8467404',
  'd7c49ec23d2732e2ea5f1daf700e6d14fae7c1e673bd1c63da77d3fe3f560c7a',
  '4dfadff09aa8a49ee38e90fb7f8a7b8cbd90c8844b639becb800a350e5b9a668',
  '2657a2b34ba729935d6f03ae4cefcf4042e7ce9893c6fc870016712c5a062460',
  '2e12374b476d27a8235c1bc7e659d250907767d95dd473898fed87f4e433a9dd',
  '04d072b30f6ce417c8c3bbc737540c2b8eaaec4e1ec520b2c2a26f60f124d7c7',
  '266c1fd0e87889f886cafcc08e16909dcd75376b07c622e84e6ef3096d59d230',
  '006cc6b3b6928700ac2bb088ad04b60f4e22294ea365a7b4d4b2bae25fb3dfda',
  '91ad754b3f02ef934cae2fec3d283055616ffe96f29c043010a7684d185f6e25',
  'cbb5e3902a56af94be76ec451586ff36b94bcdb7a0fd11418d54764e93ed894a',
  'adf6b81a627c7f503e04c7bbfa4de6250baaadcca43a717866adbd4c4955c960',
  '4fac145556384e14eb53b053b25bb55e5dc41e22b01da42373dfca6834b49d0a',
  '27f58ce87ad37f8a1539e028352d96922ffc7c4ede0a08a217bf9108707f3cb6',
  '73b16542e22458861b6dfae33cb108caddcdcf3474afa5b349abcee77ed276e1',
  '3c7582613a7ee0a5e15cdf61166e899435ae35da4151021a909b7e2118b706e9',
  '6c4bd7c45c2805f2bcfc26400df6f6627a4ff69813f6028cef8a5071e22c5638',
];

function transcript(i: number): string {
  const n = 3 + (i % 4);
  const strategy = getStrategy('tree-bid-v3+plan-play-v1');
  const seats: SeatInfo[] = Array.from({ length: n }, (_, s) => ({
    seat: s,
    playerId: `ai-${s}`,
    name: `AI ${s}`,
    kind: 'ai' as const,
    strategy: strategy.name,
  }));
  const ids: string[] = [];
  const wrapped = recordingStrategy(strategy, (d) => ids.push(d.chosen.id));
  const start = createGame({
    gameId: 'frozen',
    rules: getPreset('argentina-fidepo'),
    seats,
    seed: `frozen-v3-${i}`,
  });
  runAiLoop(
    start.state,
    seats.map((s) => createAiPlayer(s.seat, s.name, wrapped)),
  );
  return sha256(ids.join(','));
}

describe('tree-bid-v3+plan-play-v1', () => {
  it('plays 20 seeded games move-for-move as recorded', () => {
    const got = Array.from({ length: 20 }, (_, i) => transcript(i));
    expect(got).toEqual(TRANSCRIPTS);
  }, 300_000);
});
