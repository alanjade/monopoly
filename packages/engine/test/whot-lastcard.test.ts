import { describe, expect, it } from 'vitest';
import * as whot from '../src/whot';

/** Seat 0 holds two cards, both playable on the circle 3. */
const table = (lastCard: boolean): whot.Whot => ({
  ...whot.newGame(2, 1, { ...whot.CLASSIC, lastCard }),
  hands: [[{ id: 100, shape: 'circle', n: 4 }, { id: 101, shape: 'circle', n: 7 }], [{ id: 102, shape: 'star', n: 3 }, { id: 103, shape: 'star', n: 4 }]],
  pile: [{ id: 104, shape: 'circle', n: 3 }],
});

describe('Whot! last card rule', () => {
  it('gives two cards to a player who does not call', () => {
    const g = whot.play(table(true), 100);
    expect(g.hands[0]).toHaveLength(3);
    expect(g.last?.missed).toBe(2);
    expect(g.turn).toBe(1);
  });

  it('costs nothing when called, or with the rule off', () => {
    expect(whot.play(table(true), 100, undefined, true).hands[0]).toHaveLength(1);
    expect(whot.play(table(false), 100).hands[0]).toHaveLength(1);
  });

  it('is always called by bots', () => {
    expect(whot.botPick(table(true))).toMatchObject({ type: 'play', call: true });
  });
});
