import { describe, expect, it } from 'vitest';
import { HOME, YARD, moveSum, newGame, roll, sumMovable, trackIndex } from '@/lib/ludo';
import type { Ludo, Mode } from '@/lib/ludo';
import { plan } from '@/lib/ludo-walk';

/** Green's first piece at `pos`, everything else in the yard unless given. */
const at = (pos: number, mode: Mode = 'naija', other?: { seat: number; pos: number }): Ludo => {
  const g = newGame(4, 1, mode);
  g.pieces[0]![0] = pos;
  if (other) g.pieces[other.seat]![0] = other.pos;
  return g;
};
/** The position on `seat`'s own path that is the same cell as green's `pos`. */
const sameCell = (seat: number, pos: number) => Array.from({ length: 51 }, (_, p) => p).find((p) => trackIndex(seat, p) === trackIndex(0, pos))!;

describe('both dice as one move', () => {
  it('moves one piece by the total and ends the turn', () => {
    const g = moveSum(roll(at(5), 2, 3), { seat: 0, piece: 0 });
    expect(g.pieces[0]![0]).toBe(10);
    expect(g.dice).toBeNull();
    expect(g.turn).toBe(1);
  });

  it('passes over an opponent halfway', () => {
    const halfway = sameCell(1, 7);
    const g = moveSum(roll(at(5, 'naija', { seat: 1, pos: halfway }), 2, 3), { seat: 0, piece: 0 });
    expect(g.pieces[0]![0]).toBe(10);
    expect(g.pieces[1]![0]).toBe(halfway);
  });

  it('captures where it lands, and animates the whole way there and home', () => {
    const before = roll(at(5, 'naija', { seat: 1, pos: sameCell(1, 15) }), 6, 4);
    const after = moveSum(before, { seat: 0, piece: 0 });
    expect(after.pieces[1]![0]).toBe(YARD);
    expect(after.pieces[0]![0]).toBe(HOME);
    const frames = plan(before.pieces, after.pieces, before.hands)!;
    expect(frames.filter((f) => f.cue === 'hop')).toHaveLength(10);
  });

  it('brings a piece out with a six and carries on with the other die', () => {
    const before = roll(at(YARD), 6, 3);
    const after = moveSum(before, { seat: 0, piece: 0 });
    expect(after.pieces[0]![0]).toBe(3);
    expect(plan(before.pieces, after.pieces, before.hands)).toHaveLength(4);
  });

  it('is not offered without a six in the yard, past home, or with one die', () => {
    expect(sumMovable(roll(at(YARD), 2, 3))).toEqual([]);
    expect(sumMovable(roll(at(HOME - 4), 2, 3))).toEqual([]);
    expect(sumMovable(roll(at(5, 'flex'), 6, 1))).toEqual([]);
  });

  it('gives another roll after a double six', () => {
    const g = moveSum(roll(at(5), 6, 6), { seat: 0, piece: 0 });
    expect(g.pieces[0]![0]).toBe(17);
    expect(g.turn).toBe(0);
    expect(g.dice).toBeNull();
  });
});
