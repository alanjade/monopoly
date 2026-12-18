import { describe, expect, it } from 'vitest';
import * as w from '../src/whot';

describe('whot refill cap', () => {
  it('always ends with refill on, at every table size', () => {
    for (const n of [2, 4, 6, 8]) {
      for (let seed = 1; seed <= 25; seed++) {
        let g = w.newGame(n, seed, { ...w.CLASSIC, replenish: true });
        for (let t = 0; g.winner === null && t < 1500; t++) g = w.reduce(g, w.botPick(g, 'balanced'));
        expect(g.winner, `${n} players, seed ${seed}`).not.toBeNull();
        expect(g.refills ?? 0).toBeLessThanOrEqual(w.REFILLS_MAX);
      }
    }
  });
});
