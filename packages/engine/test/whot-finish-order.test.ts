import { describe, expect, it } from 'vitest';
import * as w from '../src/whot';

describe('whot Finish order', () => {
  it('keeps going when the market runs dry, so several players can go out', () => {
    let total = 0;
    for (const n of [4, 6, 8]) {
      for (let seed = 1; seed <= 40; seed++) {
        let g = w.newGame(n, seed, { ...w.CLASSIC, mode: 'finish' });
        for (let t = 0; g.winner === null && t < 3000; t++) g = w.reduce(g, w.botPick(g, 'balanced'));
        expect(g.winner, `${n} players, seed ${seed}`).not.toBeNull();
        total += (g.placed ?? []).length;
      }
    }
    expect(total / 120).toBeGreaterThan(1.5);
  });

  it('a player with an empty market passes, and the game ends once everyone has passed', () => {
    const g = w.newGame(3, 1, { ...w.CLASSIC, mode: 'finish' });
    g.market = []; g.pile = [g.pile[0]!];
    let x = w.draw(g);
    expect(x.winner).toBeNull();
    expect(x.turn).toBe(1);
    x = w.draw(x);
    expect(x.winner).toBeNull();
    x = w.draw(x);
    expect(x.winner).not.toBeNull();
  });
});
