import { describe, expect, it } from 'vitest';
import * as ayo from '../src/ayo';

const at = (pits: number[]): ayo.Ayo => ({ ...ayo.newGame(), pits });

describe('ayo', () => {
  it('sows anticlockwise and skips the starting house', () => {
    const g = ayo.play(at([12, 0, 0, 0, 0, 0, 4, 4, 4, 4, 4, 4]), 0);
    expect(g.pits[0]).toBe(0);
    expect(g.pits[1]).toBe(2);
  });
  it('captures twos and threes backwards', () => {
    const g = ayo.play(at([0, 0, 0, 0, 0, 3, 1, 2, 1, 4, 0, 0]), 5);
    expect(g.store[0]).toBe(7);
  });
  it('forfeits a capture that would empty the other row', () => {
    const g = ayo.play(at([0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0]), 5);
    expect(g.store[0]).toBe(0);
  });
  it('makes you feed an empty row', () => {
    expect(ayo.legalMoves(at([1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0]))).toEqual([5]);
  });
  it('bot games finish with all 48 seeds accounted for', () => {
    let g = ayo.newGame();
    let seed = 1;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    while (g.winner === null && !g.draw) {
      g = ayo.play(g, ayo.botMove(g, g.turn === 0 ? 'medium' : 'easy', rand));
      expect(g.store[0] + g.store[1] + g.pits.reduce((a, b) => a + b, 0)).toBe(48);
    }
  });
});
