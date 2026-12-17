import { describe, expect, it } from 'vitest';
import * as snakes from '../src/snakes';

describe('snakes: leaving the game', () => {
  it('a player who leaves is skipped and the others play on', () => {
    let g = snakes.newGame(3, 1);
    g = snakes.resign(g, 1);
    expect(g.out).toEqual([false, true, false]);
    expect(g.winner).toBeNull();
    // Seat 0 rolls something other than a 6: play goes to seat 2, not the one who left.
    const m = snakes.move({ ...g, turn: 0 }, 2);
    expect(m.turn).toBe(2);
    expect(snakes.move({ ...g, turn: 2 }, 3).turn).toBe(0);
  });
  it('resigning on your own turn passes it on', () => {
    const g = snakes.resign(snakes.newGame(3, 1), 0);
    expect(g.turn).toBe(1);
  });
  it('the last player left wins, and nothing more can be done once it is over', () => {
    const g = snakes.resign(snakes.resign(snakes.newGame(3, 1), 0), 2);
    expect(g.winner).toBe(1);
    expect(snakes.resign(g, 1)).toBe(g);
    expect(() => snakes.roll(g)).toThrow();
  });
  it('a game nobody left plays as before', () => {
    const g = snakes.newGame(2, 1);
    expect(g.out).toBeUndefined();
    expect(snakes.move(g, 2).turn).toBe(1);
  });
});
