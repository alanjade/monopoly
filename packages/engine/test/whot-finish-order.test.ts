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

  it('always ends with every player but one out, at every table size', () => {
    for (const n of [3, 4, 5, 6, 8]) {
      for (const level of ['cautious', 'balanced', 'aggressive'] as const) {
        for (let seed = 1; seed <= 30; seed++) {
          let g = w.newGame(n, seed, { ...w.CLASSIC, mode: 'finish' });
          for (let t = 0; g.winner === null && t < 3000; t++) g = w.reduce(g, w.botPick(g, level));
          expect(g.winner, `${n} players, ${level}, seed ${seed}`).not.toBeNull();
          expect(g.placed, `${n} players, ${level}, seed ${seed}`).toHaveLength(n - 1);
          expect(g.hands.filter((h) => h.length === 0), `${n} players, ${level}, seed ${seed}`).toHaveLength(n - 1);
          expect(new Set(w.standings(g)).size).toBe(n);
        }
      }
    }
  });

  it('refills the market in Finish order without a cap, whatever replenish says', () => {
    const g = w.newGame(4, 1, { ...w.CLASSIC, mode: 'finish', replenish: false });
    g.market = [];
    g.pile = [g.pile[0]!, ...g.hands[3]!.splice(0, 4), g.pile[0]!].map((c, i) => ({ ...c, id: 100 + i }));
    g.refills = w.REFILLS_MAX + 5;
    g.pick = 0;
    const x = w.draw(g);
    expect(x.hands[0]!.length).toBe(g.hands[0]!.length + 1);
    expect(x.refills).toBe(w.REFILLS_MAX + 6);
    expect(x.winner).toBeNull();
  });

  it('a player with an empty market passes, and when everyone has passed the player on turn puts a card down', () => {
    const g = w.newGame(3, 1, { ...w.CLASSIC, mode: 'finish' });
    g.market = []; g.pile = [g.pile[0]!];
    let x = w.draw(g);
    expect(x.winner).toBeNull();
    expect(x.turn).toBe(1);
    x = w.draw(x);
    expect(x.winner).toBeNull();
    const before = x.hands[2]!.length;
    x = w.draw(x);
    expect(x.winner).toBeNull();
    expect(x.hands[2]!.length).toBe(before - 1);
    expect(x.pile).toHaveLength(2);
    expect(x.turn).toBe(0);
    expect(x.stall).toBe(0);
  });
});
