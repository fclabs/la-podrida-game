// Spec 14 compatibility: the dealer restriction on 1-card hands of the new default (VC-1430),
// replay of stored games under the legacy and the new rules (VC-1443, VC-1444) and a stored
// legacy game that keeps its old void rule through the service (VC-1448, BR-1401).
import { describe, expect, it } from 'vitest';
import { cardId } from '@/src/domain/cards';
import { getPreset } from '@/src/domain/presets';
import { applyMove, currentActor, ENGINE_VERSION, legalMoves } from '@/src/engine/engine';
import { evaluate } from '@/src/score/score-engine';
import { replayGame } from '@/src/service/replay';
import { newShippedGame, legacyRules } from '../engine/helpers';
import { LEGACY_PRESETS } from '../support/legacy-presets';
import { chainSeats, buildStoredChain } from './support/replay-fixtures';
import { makeService, storeHandmadeGame } from './support/service-fixtures';

describe('VC-1430 dealer restriction on a 1-card hand of the default preset', () => {
  it.each([
    [[0, 0, 0], ['bid:0']],
    [[1, 0, 0], ['bid:1']],
    [
      [1, 1, 0],
      ['bid:0', 'bid:1'],
    ],
  ])('first three bids %j -> dealer may bid %j', (bids, expected) => {
    let state = newShippedGame('argentina-fidepo', 4, 'one-card').state;
    expect(state.hand?.cardsPerPlayer).toBe(1);
    const dealer = state.hand!.dealer;
    for (const bid of bids) {
      const seat = currentActor(state)!;
      expect(seat).not.toBe(dealer);
      state = applyMove(state, seat, `bid:${bid}`).state;
    }
    expect(currentActor(state)).toBe(dealer);
    expect(legalMoves(state, dealer).map((m) => m.id)).toEqual(expected);
  });
});

describe('replay of stored games (BR-1401, BR-1405)', () => {
  it('VC-1443: a game stored with the pre-change argentina rules replays exactly', () => {
    const rules = legacyRules('argentina-fidepo');
    const { meta, commits } = buildStoredChain({ seed: 'golden-seed', rules });
    expect(ENGINE_VERSION).toBe(1);
    expect(commits.at(-1)?.state.phase).toBe('game-over');
    expect(commits[0].state.rules).toEqual(LEGACY_PRESETS['argentina-fidepo']);
    expect(commits[0].state.handPlan).toHaveLength(22);
    const states = replayGame(meta, commits);
    expect(states).toHaveLength(commits.length);
    states.forEach((state, i) => {
      expect(state).toEqual(commits[i].state);
      expect(evaluate(state)).toEqual(commits[i].scoreboard);
    });
  });

  it('VC-1444: a game with the new default rules replays exactly through all three max hands', () => {
    const { meta, commits } = buildStoredChain({ seed: 'golden-seed' });
    expect(commits[0].state.rules).toEqual(getPreset('argentina-fidepo'));
    expect(commits[0].state.handPlan).toHaveLength(27);
    const final = commits.at(-1)!.state;
    expect(final.phase).toBe('game-over');
    const maxHands = final.completedHands.filter((h) => h.cardsPerPlayer === 13);
    expect(maxHands.map((h) => h.handIndex)).toEqual([12, 13, 14]);
    expect(maxHands.every((h) => h.trumpSuit === null)).toBe(true);
    const states = replayGame(meta, commits);
    states.forEach((state, i) => {
      expect(state).toEqual(commits[i].state);
      expect(evaluate(state)).toEqual(commits[i].scoreboard);
    });
  });
});

describe('VC-1448 a stored legacy game keeps the old void rule through the service', () => {
  it('rules equal the legacy literal and a void seat holding a trump is offered only trumps', async () => {
    const { service, state } = makeService();
    const token = 'legacy-human-token';
    const seats = chainSeats();
    let forced = 0;
    for (const [i, seed] of ['legacy-1', 'legacy-2', 'legacy-3'].entries()) {
      const gameId = `legacygame${i + 2}`.padEnd(26, 'a');
      await storeHandmadeGame(state, {
        gameId,
        seats,
        tokens: [token, null, null, null],
        seed,
        rules: legacyRules('argentina-fidepo'),
      });
      expect((await state.loadLatest(gameId)).state.rules).toEqual(
        LEGACY_PRESETS['argentina-fidepo'],
      );
      let update = await service.getUpdate(gameId, token);
      let n = 0;
      while (update.view.phase !== 'game-over') {
        const { view } = update;
        const trump = view.trumpCard;
        const led = view.currentTrick[0]?.card.suit;
        if (view.phase === 'playing' && trump !== null && led !== undefined) {
          const hasLed = view.yourHand.some((c) => c.suit === led);
          const trumps = view.yourHand.filter((c) => c.suit === trump.suit);
          if (!hasLed && trumps.length > 0) {
            const offered = update.legalMoves.map((m) =>
              m.move.type === 'play' ? cardId(m.move.card) : '',
            );
            expect(offered.sort()).toEqual(trumps.map(cardId).sort());
            forced++;
          }
        }
        update = await service.submitMove(gameId, token, {
          version: update.version,
          moveId: update.legalMoves[0].id,
          clientRequestId: `m-${n++}`,
        });
      }
    }
    expect(forced).toBeGreaterThan(0);
  });
});
