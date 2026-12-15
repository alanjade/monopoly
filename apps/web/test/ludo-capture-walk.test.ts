import { describe, expect, it } from 'vitest';
import { HOME, YARD, move, newGame, roll } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';
import { plan } from '@/lib/ludo-walk';

const put = (g: Ludo, seat: number, pos: number[]): Ludo => ({ ...g, pieces: g.pieces.map((r, s) => (s === seat ? pos : r)) });

describe('ludo walk', () => {
  it('hops square by square, and a plain move is unchanged', () => {
    const f = plan([[10, YARD, YARD, YARD], [YARD, YARD, YARD, YARD]], [[13, YARD, YARD, YARD], [YARD, YARD, YARD, YARD]])!;
    expect(f.map((x) => x.pieces[0]![0])).toEqual([11, 12, 13]);
    expect(f.every((x) => x.cue === 'hop')).toBe(true);
  });

  it('a Naija capture: hops to the cell, the victim goes to its house, then the capturer goes home', () => {
    let g = put(newGame(4, 1, 'naija'), 0, [3, 30, YARD, YARD]);
    g = put(g, 1, [45, YARD, YARD, YARD]);
    const rolled = roll(g, 3, 4);
    const after = move(rolled, { seat: 0, piece: 0, die: 3 });
    expect(after.pieces[0]![0]).toBe(HOME);
    const f = plan(rolled.pieces, after.pieces, after.hands)!;
    expect(f).not.toBeNull();
    expect(f.map((x) => x.cue)).toEqual(['hop', 'hop', 'hop', 'jail', 'cash']);
    expect(f.slice(0, 3).map((x) => x.pieces[0]![0])).toEqual([4, 5, 6]);
    expect(f[3]!.pieces[0]![0]).toBe(6); // still on the cell while the victim goes back
    expect(f[3]!.pieces[1]![0]).toBe(YARD);
    expect(f[4]!.pieces).toEqual(after.pieces);
  });

  it('plays the win cue when that capture brings the last piece home', () => {
    let g = put(newGame(4, 1, 'naija'), 0, [HOME, HOME, HOME, 3]);
    g = put(g, 1, [45, YARD, YARD, YARD]);
    const rolled = roll(g, 3, 1);
    const after = move(rolled, { seat: 0, piece: 3, die: 3 });
    expect(plan(rolled.pieces, after.pieces, after.hands)!.at(-1)!.cue).toBe('win');
  });

  it('just jumps when a position is not one move on', () => {
    expect(plan([[0, YARD, YARD, YARD]], [[30, YARD, YARD, YARD]])).toBeNull();
  });
});
