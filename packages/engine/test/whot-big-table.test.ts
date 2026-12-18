import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS, dealSize, newGame, playable } from '../src/whot';
import { MAX_BY_GAME } from '../src/lobby';

describe('Whot! with up to eight players', () => {
  it('deals fewer cards at a bigger table', () => {
    expect([2, 3, 4, 5, 6, 7, 8].map(dealSize)).toEqual([6, 6, 6, 5, 5, 4, 4]);
    expect(MAX_PLAYERS).toBe(8);
    expect(MAX_BY_GAME.whot).toBe(8);
  });
  it.each([2, 4, 5, 6, 7, 8])('%i players: everyone holds the same number, nobody shares a card, and the market is not empty', (n) => {
    const g = newGame(n, 42);
    expect(g.hands.map((h) => h.length)).toEqual(Array(n).fill(dealSize(n)));
    const ids = [...g.hands.flat(), ...g.market, ...g.pile].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(g.market.length).toBeGreaterThan(15);
    expect(playable(g)).toBeDefined();
  });
  it('still refuses nine', () => { expect(() => newGame(9)).toThrow(); });
});
