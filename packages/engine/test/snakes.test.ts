import { describe, expect, it } from 'vitest';
import * as s from '../src/snakes';

const at = (...pos: number[]): s.Snakes => ({ ...s.newGame(pos.length), pos });

describe('Snakes and Ladders', () => {
  it('climbs ladders and slides down snakes', () => {
    expect(s.move(at(0, 0), 3).last).toMatchObject({ to: 22, kind: 'ladder' });
    expect(s.move(at(22, 0), 3).last).toMatchObject({ to: 5, kind: 'snake' });
  });
  it('gives another turn on a 6', () => {
    expect(s.move(at(10, 0), 6).turn).toBe(0);
    expect(s.move(at(10, 0), 2).turn).toBe(1);
  });
  it('needs the exact roll to finish', () => {
    expect(s.move(at(97, 0), 5).last).toMatchObject({ to: 97, kind: 'stay' });
    expect(s.move(at(97, 0), 3).winner).toBe(0);
  });
  it('has no square that both starts and ends a jump, and games finish', () => {
    const jumps = { ...s.LADDERS, ...s.SNAKES };
    for (const to of Object.values(jumps)) expect(jumps[to]).toBeUndefined();
    for (let seed = 1; seed <= 20; seed++) {
      let g = s.newGame(4, seed);
      for (let i = 0; i < 5000 && g.winner === null; i++) g = s.roll(g);
      expect(g.winner).not.toBeNull();
    }
  });
});
