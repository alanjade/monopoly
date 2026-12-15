import { describe, expect, it } from 'vitest';
import { ludo } from '../src/index';

describe('ludo.resignPlayer', () => {
  it('with two players the other one wins at once', () => {
    const g = ludo.newGame(2, 3);
    const end = ludo.resignPlayer(g, 1);
    expect(end.winner).toBe(0);
    expect(end.hands).toEqual([[0, 2]]);
  });
  it('with four players the game goes on without the colours that left, and the turn moves on if it was theirs', () => {
    const g = ludo.newGame(4, 3); // turn: colour 0
    const end = ludo.resignPlayer(g, 0);
    expect(end.winner).toBeNull();
    expect(end.seats).toEqual([1, 2, 3]);
    expect(end.turn).toBe(1);
    expect(end.dice).toBeNull();
    // Someone else leaving does not change whose turn it is.
    const other = ludo.resignPlayer(g, 2);
    expect(other.turn).toBe(0);
    expect(other.seats).toEqual([0, 1, 3]);
  });
  it('the game can still be played out after someone leaves', () => {
    let g = ludo.resignPlayer(ludo.newGame(4, 11), 1);
    for (let i = 0; i < 20000 && g.winner === null; i++) {
      g = ludo.rollRandom(g);
      g = ludo.stuck(g) ? ludo.pass(g) : ludo.move(g, ludo.botPick(g, 'balanced'));
    }
    expect(g.winner).not.toBeNull();
    expect([0, 2, 3]).toContain(g.winner);
  });
  it('ignores a game that is over, or a player who is not there', () => {
    const g = ludo.newGame(2, 1);
    expect(ludo.resignPlayer(g, 5)).toBe(g);
    const over = ludo.resignPlayer(g, 0);
    expect(ludo.resignPlayer(over, 0)).toBe(over);
  });
});
