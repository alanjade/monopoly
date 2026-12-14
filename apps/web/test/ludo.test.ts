import { describe, expect, it } from 'vitest';
import { HOME, SAFE, SEATS, TRACK, YARD, botPick, move, movable, newGame, options, pass, pieceSpot, roll, stuck, trackIndex } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';

const key = (c: readonly [number, number]) => `${c[0]},${c[1]}`;
/** Move colour `seat`'s piece with a die; the colour defaults to the player's first. */
const mv = (g: Ludo, piece: number, die: number, seat = g.turn) => move(g, { seat, piece, die });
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

const d6 = () => 1 + Math.floor(Math.random() * 6);
const botTurn = (s: Ludo): Ludo => {
  if (s.dice === null) return roll(s, d6(), d6());
  if (stuck(s)) return pass(s);
  const step = botPick(s);
  return move(s, step);
};

describe('ludo rules', () => {
  it('a six on either die leaves the yard, and the other die can run the new piece', () => {
    expect(stuck(roll(newGame(4), 3, 4))).toBe(true);
    let g = roll(newGame(4), 3, 6);
    expect(options(g).map((o) => o.die)).toEqual([6, 6, 6, 6]); // the 3 has nothing to move yet
    g = mv(g, 1, 6);
    expect(g.turn).toBe(0);
    expect(g.left).toEqual([3]);
    g = mv(g, 1, 3);
    expect(g.pieces[0]![1]).toBe(3);
    expect(g.turn).toBe(1); // one six alone earns nothing extra
    expect(g.dice).toBeNull();
  });
  it('splits the dice between two pieces', () => {
    let g = put(newGame(4), 0, [10, 20, YARD, YARD]);
    g = mv(mv(roll(g, 2, 5), 0, 2), 1, 5);
    expect(g.pieces[0]!.slice(0, 2)).toEqual([12, 25]);
  });
  it('makes you use both dice when the board allows it', () => {
    // Finishing piece 0 with the 6 would strand the 2, so that choice is not offered.
    const g = roll(put(newGame(4), 0, [50, YARD, HOME, HOME]), 6, 2);
    expect(options(g)).toContainEqual({ seat: 0, piece: 0, die: 2 });
    expect(options(g)).toContainEqual({ seat: 0, piece: 1, die: 6 });
    expect(options(g)).not.toContainEqual({ seat: 0, piece: 0, die: 6 });
  });
  it('double six rolls again, and a third one is lost', () => {
    let g = newGame(4);
    for (let i = 0; i < 2; i++) {
      g = roll(g, 6, 6);
      g = mv(mv(g, 0, 6), 0, 6);
      expect(g.turn).toBe(0);
      expect(g.dice).toBeNull();
    }
    g = roll(g, 6, 6);
    expect(stuck(g)).toBe(true);
    expect(pass(g).turn).toBe(1);
    expect(pass(g).doubles).toBe(0);
  });
  it('a capture with the first die still leaves the second, then rolls again', () => {
    let g = put(newGame(4), 0, [3, YARD, YARD, YARD]);
    g = put(g, 1, [45, YARD, YARD, YARD]);
    g = mv(roll(g, 3, 4), 0, 3);
    expect(g.pieces[1]![0]).toBe(YARD);
    expect(g.event.kind).toBe('capture');
    expect(g.left).toEqual([4]);
    g = mv(g, 0, 4);
    expect(g.turn).toBe(0);
    expect(g.dice).toBeNull();
  });
  it('never captures on a safe cell, or a pair', () => {
    let g = put(newGame(4), 0, [5, YARD, YARD, YARD]);
    g = put(g, 1, [47, YARD, YARD, YARD]);
    expect(SAFE.has(47)).toBe(true);
    expect(mv(roll(g, 3, 1), 0, 3).pieces[1]![0]).toBe(47);
    let pair = put(newGame(4), 0, [3, YARD, YARD, YARD]);
    pair = put(pair, 1, [45, 45, YARD, YARD]);
    expect(mv(roll(pair, 3, 1), 0, 3).pieces[1]).toEqual([45, 45, YARD, YARD]);
  });
  it('wins as soon as the last piece is home, with a die to spare', () => {
    const g = put(newGame(4), 0, [HOME, HOME, HOME, 55]);
    const done = mv(roll(g, 1, 4), 3, 1);
    expect(done.winner).toBe(0);
    expect(movable(done)).toEqual([]);
  });
  it('two players hold two colours each and share the dice between them', () => {
    const g = newGame(2);
    expect(g.hands).toEqual([[0, 2], [1, 3]]);
    expect(pass(g).turn).toBe(1);
    expect(pass(pass(g)).turn).toBe(0);
    const out = mv(mv(roll(g, 6, 6), 0, 6, 0), 0, 6, 2); // one piece of each colour comes out
    expect([out.pieces[0]![0], out.pieces[2]![0]]).toEqual([0, 0]);
  });
  it('never captures your own other colour', () => {
    // Seat 2 step 0 is track 13, which seat 0 reaches at step 26; use step 27 (track 14), an ordinary cell.
    let g = put(newGame(2), 0, [24, YARD, YARD, YARD]);
    g = put(g, 2, [1, YARD, YARD, YARD]);
    expect(trackIndex(0, 27)).toBe(trackIndex(2, 1));
    expect(mv(roll(g, 3, 1), 0, 3, 0).pieces[2]![0]).toBe(1);
  });
  it('needs both colours home to win with two players', () => {
    const g = put(newGame(2), 0, [HOME, HOME, HOME, 55]);
    expect(mv(roll(g, 1, 4), 3, 1, 0).winner).toBeNull();
    expect(mv(roll(put(g, 2, [HOME, HOME, HOME, HOME]), 1, 4), 3, 1, 0).winner).toBe(0);
  });
  it('the bot uses both dice to capture, and finishes when it can', () => {
    let g = put(newGame(4), 0, [3, 30, YARD, YARD]);
    g = put(g, 1, [49, YARD, YARD, YARD]); // track 49 is seat 0's step 10: 3 + 3 + 4
    const first = botPick(roll(g, 3, 4));
    expect(first.piece).toBe(0);
    const h = put(newGame(4), 0, [54, 10, YARD, YARD]);
    expect(botPick(roll(h, 2, 3))).toEqual({ seat: 0, piece: 0, die: 2 });
  });
  it('bots alone always finish a game', () => {
    for (let game = 0; game < 10; game++) {
      let s = newGame(game % 2 ? 2 : 4), n = 0;
      while (s.winner === null && n++ < 20000) s = botTurn(s);
      expect(s.winner).not.toBeNull();
    }
  });
});
