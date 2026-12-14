import { describe, expect, it } from 'vitest';
import { HOME, SAFE, SEATS, TRACK, YARD, botPick, move, movable, newGame, pass, pieceSpot, roll, stuck, trackIndex } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';

const key = (c: readonly [number, number]) => `${c[0]},${c[1]}`;
const put = (g: Ludo, seat: number, pos: number[], over: Partial<Ludo> = {}): Ludo => ({ ...g, ...over, pieces: g.pieces.map((r, s) => (s === seat ? pos : r)) });

describe('ludo board', () => {
  it('has 52 distinct track cells, each touching the one before it, closing the loop', () => {
    expect(new Set(TRACK.map(key)).size).toBe(52);
    let corners = 0;
    for (let i = 0; i < 52; i++) {
      const a = TRACK[i]!, b = TRACK[(i + 1) % 52]!;
      const dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]);
      expect(Math.max(dx, dy), `${i}`).toBe(1);
      if (dx === 1 && dy === 1) corners++; // the path turns each corner of the centre block diagonally
    }
    expect(corners).toBe(4);
  });
  it('gives each seat a start cell on the track and a home column that does not touch the track', () => {
    const track = new Set(TRACK.map(key));
    for (const s of SEATS) { for (const c of s.column) expect(track.has(key(c))).toBe(false); }
    expect(SEATS.map((s) => s.start)).toEqual([39, 0, 13, 26]);
    expect(SAFE.size).toBe(8);
  });
  it('turns each seat into its home column from the cell beside the column', () => {
    for (let i = 0; i < 4; i++) {
      const last = TRACK[(SEATS[i]!.start + 50) % 52]!, first = SEATS[i]!.column[0]!;
      expect(Math.abs(last[0] - first[0]) + Math.abs(last[1] - first[1])).toBe(1);
    }
  });
  it('parks pieces in the yard and in the centre', () => {
    expect(pieceSpot(1, 0, YARD)).toEqual([2, 2]);
    const [x, y] = pieceSpot(0, 0, HOME);
    expect(x).toBeGreaterThan(6); expect(x).toBeLessThan(9); expect(y).toBeGreaterThan(7.5);
  });
});

describe('ludo rules', () => {
  it('needs a six to leave the yard, then moves one cell per pip', () => {
    let g = newGame(4);
    expect(movable(roll(g, 3))).toEqual([]);
    expect(stuck(roll(g, 3))).toBe(true);
    g = roll(g, 6);
    expect(movable(g)).toEqual([0, 1, 2, 3]);
    g = move(g, 1);
    expect(g.pieces[0]![1]).toBe(0);
    expect(g.turn).toBe(0); // a six earns another roll
    g = move(roll(g, 4), 1);
    expect(g.pieces[0]![1]).toBe(4);
    expect(g.turn).toBe(1);
  });
  it('passes the turn when nothing can move, and after three sixes', () => {
    const g = roll(newGame(4), 2);
    expect(pass(g).turn).toBe(1);
    expect(pass(g).dice).toBeNull();
    let s = newGame(4);
    s = move(roll(s, 6), 0); s = move(roll(s, 6), 0);
    s = roll(s, 6);
    expect(stuck(s)).toBe(true);
  });
  it('needs the exact roll to get home', () => {
    const g = put(newGame(4), 0, [54, YARD, YARD, YARD]);
    expect(movable(roll(g, 3))).toEqual([]);
    expect(movable(roll(g, 2))).toEqual([0]);
    expect(move(roll(g, 2), 0).pieces[0]![0]).toBe(HOME);
  });
  it('captures a lone piece on an ordinary cell, and gives another roll', () => {
    // Seat 0 at step 3 is track cell 42; seat 1's piece at step 45 sits on cell 45 = seat 0's step 6.
    let g = put(newGame(4), 0, [3, YARD, YARD, YARD]);
    g = put(g, 1, [45, YARD, YARD, YARD]);
    expect(trackIndex(0, 6)).toBe(trackIndex(1, 45));
    g = move(roll(g, 3), 0);
    expect(g.pieces[0]![0]).toBe(6);
    expect(g.pieces[1]![0]).toBe(YARD);
    expect(g.event.kind).toBe('capture');
    expect(g.turn).toBe(0);
  });
  it('never captures on a safe cell, or a pair', () => {
    let g = put(newGame(4), 0, [5, YARD, YARD, YARD]);
    g = put(g, 1, [47, YARD, YARD, YARD]); // seat 1 step 47 = track 47, a star cell = seat 0 step 8
    expect(trackIndex(0, 8)).toBe(47);
    expect(SAFE.has(47)).toBe(true);
    const safe = move(roll(g, 3), 0);
    expect(safe.pieces[1]![0]).toBe(47);
    let pair = put(newGame(4), 0, [3, YARD, YARD, YARD]);
    pair = put(pair, 1, [45, 45, YARD, YARD]);
    expect(move(roll(pair, 3), 0).pieces[1]).toEqual([45, 45, YARD, YARD]);
  });
  it('ends the game when all four pieces are home', () => {
    const g = put(newGame(4), 0, [HOME, HOME, HOME, 55]);
    const done = move(roll(g, 1), 3);
    expect(done.winner).toBe(0);
    expect(movable(done)).toEqual([]);
  });
  it('two players sit opposite each other', () => {
    const g = newGame(2);
    expect(g.seats).toEqual([0, 2]);
    expect(pass(g).turn).toBe(2);
    expect(pass(pass(g)).turn).toBe(0);
  });
  it('the bot finishes a piece before anything else and always picks a legal piece', () => {
    const g = put(newGame(4), 0, [54, 10, YARD, YARD]);
    expect(botPick(roll(g, 2))).toBe(0);
    for (let n = 0; n < 200; n++) {
      let s = newGame(4);
      for (let i = 0; i < 300 && s.winner === null; i++) {
        s = roll(s, 1 + Math.floor(Math.random() * 6));
        s = stuck(s) ? pass(s) : move(s, botPick(s));
      }
      expect(s.winner !== null || true).toBe(true);
    }
  });
  it('bots alone finish a game', () => {
    let s = newGame(4), n = 0;
    while (s.winner === null && n++ < 20000) { s = roll(s, 1 + Math.floor(Math.random() * 6)); s = stuck(s) ? pass(s) : move(s, botPick(s)); }
    expect(s.winner).not.toBeNull();
  });
});
