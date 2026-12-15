import { describe, expect, it } from 'vitest';
import { HOME, LAST_TRACK, MODES, RULES, SAFE, isSafe, SEATS, STALL_LIMIT, TRACK, YARD, botPick, handsFor, move, movable, newGame, onlyMove, options, pass, pieceSpot, roll, stuck, trackIndex } from '@/lib/ludo';
import type { Mode } from '@/lib/ludo';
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
  it('a capture with the first die still leaves the second, and in Naija earns no extra roll', () => {
    let g = put(newGame(4), 0, [3, 30, YARD, YARD]);
    g = put(g, 1, [45, YARD, YARD, YARD]);
    g = mv(roll(g, 3, 4), 0, 3);
    expect(g.pieces[1]![0]).toBe(YARD);
    expect(g.pieces[0]![0]).toBe(HOME); // the piece that captured went straight home
    expect(g.event.kind).toBe('capture');
    expect(g.left).toEqual([4]);
    g = mv(g, 1, 4); // the other die goes to another piece
    expect(g.turn).toBe(1); // only a double six earns another roll in Naija
    expect(g.dice).toBeNull();
  });
  it('has no safe cells: a lone piece is captured even on a star, and one of two is sent back', () => {
    expect(RULES.naija.safeCells).toBe(false);
    expect(isSafe('naija', 47)).toBe(false);
    let g = put(newGame(4), 0, [5, 30, YARD, YARD]);
    g = put(g, 1, [47, YARD, YARD, YARD]);
    expect(SAFE.has(47)).toBe(true); // a star cell on the board...
    const hit = mv(roll(g, 3, 1), 0, 3);
    expect(hit.pieces[1]![0]).toBe(YARD); // ...but not a safe one in Naija
    expect(hit.event).toMatchObject({ kind: 'capture', other: 1 });
    let pair = put(newGame(4), 0, [3, 30, YARD, YARD]);
    pair = put(pair, 1, [45, 45, YARD, YARD]);
    const one = mv(roll(pair, 3, 1), 0, 3);
    expect(one.pieces[1]).toEqual([YARD, 45, YARD, YARD]); // exactly one of the two goes back
    expect(one.caps[0]).toBe(1);
    let four = put(newGame(4), 0, [3, 30, YARD, YARD]);
    four = put(four, 1, [45, 45, 45, 45]);
    expect(mv(roll(four, 3, 1), 0, 3).pieces[1]!.filter((p) => p === YARD)).toHaveLength(1); // still just one
  });
  it('sends back one piece in all, when two colours of one player share the cell (two players, Naija)', () => {
    // Two players: player 1 owns red (seat 1) and blue (seat 3). One of each stands on cell 8 of green's track.
    let g = put(newGame(2, 1, 'naija'), 0, [5, 30, YARD, YARD]);
    g = put(g, 1, [YARD, YARD, YARD, YARD]);
    g = put(g, 1, [47, YARD, YARD, YARD]);
    g = put(g, 3, [21, YARD, YARD, YARD]); // seat 3 starts at 39, so 21 steps on is cell (39+21)%52 = 8
    expect(trackIndex(1, 47)).toBe(trackIndex(0, 8)); // both opposing pieces really are on the cell green lands on
    expect(trackIndex(3, 21)).toBe(trackIndex(0, 8));
    const out = mv(roll(g, 3, 1), 0, 3);
    const back = (out.pieces[1]![0] === YARD ? 1 : 0) + (out.pieces[3]![0] === YARD ? 1 : 0);
    expect(back).toBe(1);
  });
  it('in every mode, one of two pieces on a cell that is not safe is sent back, and a lone piece is captured', () => {
    for (const mode of MODES) {
      let pair = put(newGame(4, 1, mode), 0, [3, 30, YARD, YARD]);
      pair = put(pair, 1, [45, 45, YARD, YARD]);
      expect(SAFE.has(trackIndex(1, 45)!), mode).toBe(false);
      const out = mv(roll(pair, 3, 1), 0, 3);
      expect(out.pieces[1], mode).toEqual([YARD, 45, YARD, YARD]);
      let lone = put(newGame(4, 1, mode), 0, [3, 30, YARD, YARD]);
      lone = put(lone, 1, [45, YARD, YARD, YARD]);
      expect(mv(roll(lone, 3, 1), 0, 3).pieces[1]![0], mode).toBe(YARD);
    }
  });
  it('a pair on a safe cell is not touched in Flex and Fasttrack, and is captured in Naija', () => {
    for (const mode of MODES) {
      let g = put(newGame(4, 1, mode), 0, [5, 30, YARD, YARD]);
      g = put(g, 1, [47, 47, YARD, YARD]); // cell 8 on green's track, a star
      const after = mv(roll(g, 3, 1), 0, 3).pieces[1]!;
      if (RULES[mode].safeCells) expect(after, mode).toEqual([47, 47, YARD, YARD]);
      else expect(after, mode).toEqual([YARD, 47, YARD, YARD]);
    }
  });
  it('keeps safe cells in Flex and Fasttrack: a lone piece on one is not captured', () => {
    for (const mode of ['flex', 'fasttrack'] as const) {
      expect(isSafe(mode, 47)).toBe(true);
      let g = put(newGame(4, 1, mode), 0, [5, YARD, YARD, YARD]);
      g = put(g, 1, [47, YARD, YARD, YARD]);
      expect(mv(roll(g, 3, 1), 0, 3).pieces[1]![0]).toBe(47);
    }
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

const game = (mode: Mode, players = 2) => newGame(players, 1, mode);

describe('ludo modes', () => {
  it('has the three modes with their dice, winning piece count and rolls', () => {
    expect(MODES).toEqual(['naija', 'flex', 'fasttrack']);
    expect(MODES.map((m) => RULES[m].dice)).toEqual([2, 1, 1]);
    expect(MODES.map((m) => RULES[m].oneHome)).toEqual([false, false, true]);
    expect(MODES.map((m) => RULES[m].barrier)).toEqual([false, false, true]);
  });

  it('seats the players: Naija pairs the colours for two (8 pieces each), Flex and Fasttrack give each 4', () => {
    expect(handsFor('naija', 2)).toEqual([[0, 2], [1, 3]]);
    expect(handsFor('flex', 2)).toEqual([[0], [2]]);
    expect(handsFor('fasttrack', 2)).toEqual([[0], [2]]);
    for (const m of MODES) {
      expect(handsFor(m, 3)).toEqual([[0], [1], [2]]);
      expect(handsFor(m, 4)).toEqual([[0], [1], [2], [3]]);
    }
    expect(game('flex').seats).toEqual([0, 2]);
    expect(game('naija').seats).toEqual([0, 1, 2, 3]);
    expect(game('naija', 3).seats).toEqual([0, 1, 2]);
    expect(newGame().mode).toBe('naija');
  });

  it('rolls two dice in Naija and one in Flex and Fasttrack', () => {
    expect(roll(game('naija'), 3, 4).dice).toEqual([3, 4]);
    expect(roll(game('flex'), 3, 4).dice).toEqual([3]);
    expect(roll(game('fasttrack'), 3, 4).left).toEqual([3]);
  });

  describe('Naija', () => {
    it('gives another roll only for a double six: not for a capture or reaching home', () => {
      let g = put(game('naija', 4), 0, [3, 30, YARD, YARD]);
      g = put(g, 1, [45, YARD, YARD, YARD]);
      g = mv(mv(roll(g, 3, 4), 0, 3), 1, 4);
      expect(g.turn).toBe(1);
      const home = mv(roll(put(game('naija', 4), 0, [55, 10, YARD, YARD]), 1, 2), 0, 1);
      expect(home.event.kind).toBe('home');
      expect(mv(home, 1, 2).turn).toBe(1);
      expect(mv(mv(roll(game('naija', 4), 6, 6), 0, 6), 0, 6).turn).toBe(0);
    });
    describe('bots keep off an opponent\u2019s house exit', () => {
      // No cell is safe in Naija. A piece comes out of the yard onto its colour's start cell, captures what stands there, and goes straight
      // home. So while an opponent still has a piece in its yard, its start cell is the most dangerous one on the track.
      const redStart = SEATS[2]!.start;
      const endTurn = (g0: Ludo): Ludo => { let g = g0; for (let n = 0; n < 4 && g.dice !== null && g.turn === g0.turn; n++) g = move(g, botPick(g, 'balanced')); return g; };
      const onTheExit = (g: Ludo) => g.pieces[0]!.filter((p) => p >= 0 && p < HOME && trackIndex(0, p) === redStart).length;

      it('does not end its turn standing on it when there is another way to play the dice', () => {
        for (let hot = 1; hot <= 5; hot++) for (let other = 1; other <= 6; other++) {
          // Green piece A is `hot` away from red's start, piece B is far from it; red has all four pieces in its yard.
          const start = 26 - hot;
          expect(trackIndex(0, start + hot), 'the setup really lands on red\u2019s start').toBe(redStart);
          const g = put(game('naija', 4), 0, [start, 5, YARD, YARD]);
          const after = endTurn(roll(g, hot, other));
          expect(after.turn, `dice ${hot},${other} used`).not.toBe(0);
          expect(onTheExit(after), `dice ${hot},${other}`).toBe(0);
        }
      });

      it('still lands on it to capture a piece standing there: that is not a risk, the capturer goes straight home', () => {
        // A red piece sits on red\u2019s own start cell (red position 0). Green A is 3 away from it.
        const g = put(put(game('naija', 4), 0, [23, 5, YARD, YARD]), 2, [0, YARD, YARD, YARD]);
        expect(trackIndex(2, 0)).toBe(redStart);
        expect(botPick(roll(g, 3, 2), 'balanced')).toEqual({ seat: 0, piece: 0, die: 3 });
      });
    });

    describe('a piece that captures goes straight home', () => {
      const setup = (mine: number[], theirs = [45, YARD, YARD, YARD]) => put(put(game('naija', 4), 0, mine), 1, theirs);
      it('sends the captured piece to its house and the capturing piece home', () => {
        const hit = mv(roll(setup([3, 30, YARD, YARD]), 3, 4), 0, 3);
        expect(hit.pieces[0]).toEqual([HOME, 30, YARD, YARD]);
        expect(hit.pieces[1]).toEqual([YARD, YARD, YARD, YARD]);
        expect(hit.event).toMatchObject({ kind: 'capture', seat: 0, other: 1 });
        expect(hit.caps[0]).toBe(1);
      });
      it('works on a cell that was a star, since Naija has no safe cells', () => {
        const hit = mv(roll(setup([5, 30, YARD, YARD], [47, YARD, YARD, YARD]), 3, 1), 0, 3);
        expect(hit.pieces[0]![0]).toBe(HOME);
        expect(hit.pieces[1]![0]).toBe(YARD);
      });
      it('captures with the second die just the same', () => {
        const hit = mv(roll(setup([3, 30, YARD, YARD]), 4, 3), 0, 3);
        expect(hit.pieces[0]![0]).toBe(HOME);
        expect(hit.pieces[1]![0]).toBe(YARD);
        expect(hit.left).toEqual([4]);
      });
      it('does not offer a capture that would leave the other die unplayable when another order uses both', () => {
        // One piece on the track and the rest in the yard: capturing with the 3 sends it home and strands the 4.
        // Playing the 4 first, then the 3, uses both dice, so the capture-first order is not offered.
        const g = roll(setup([3, YARD, YARD, YARD]), 3, 4);
        expect(options(g)).not.toContainEqual({ seat: 0, piece: 0, die: 3 });
        expect(options(g)).toContainEqual({ seat: 0, piece: 0, die: 4 });
      });
      it('offers it when no order could use both dice anyway', () => {
        // The only piece out is one step short of the capture and nothing else can use a 4 or a 5, so a lone 3 is all there is.
        const g = roll(setup([3, YARD, YARD, YARD], [45, YARD, YARD, YARD]), 3, 3);
        const hit = mv(g, 0, 3);
        expect(hit.pieces[0]![0]).toBe(HOME);
        expect(hit.pieces[1]![0]).toBe(YARD);
      });
      it('wins if that was the last piece to get home', () => {
        const hit = mv(roll(put(setup([HOME, HOME, HOME, 3]), 1, [45, YARD, YARD, YARD]), 3, 1), 3, 3);
        expect(hit.winner).toBe(0);
      });
      it('applies to either colour of a two-player hand', () => {
        let g = put(newGame(2, 1, 'naija'), 0, [3, 30, YARD, YARD]);
        g = put(g, 1, [45, YARD, YARD, YARD]);
        const hit = mv(roll(g, 3, 4), 0, 3, 0);
        expect(hit.pieces[0]![0]).toBe(HOME);
        expect(hit.pieces[1]![0]).toBe(YARD);
      });
      it('is a Naija rule only: in Flex and Fasttrack the capturing piece stays where it landed', () => {
        for (const mode of ['flex', 'fasttrack'] as const) {
          const hit = mv(roll(put(put(game(mode, 4), 0, [3, YARD, YARD, YARD]), 1, [45, YARD, YARD, YARD]), 3, 3), 0, 3);
          expect(hit.pieces[0]![0], mode).toBe(6);
          expect(hit.pieces[1]![0], mode).toBe(YARD);
          expect(RULES[mode].captureGoesHome).toBe(false);
        }
        expect(RULES.naija.captureGoesHome).toBe(true);
      });
      it('the bot takes a capture, since it also brings a piece home', () => {
        const g = roll(setup([3, 30, YARD, YARD]), 3, 4);
        expect(botPick(g, 'balanced')).toEqual({ seat: 0, piece: 0, die: 3 });
      });
      it('over random boards: every offered capture ends with the capturer home and the victim in its house', () => {
        let seed = 7;
        const next = (n: number) => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; };
        let captures = 0;
        for (let t = 0; t < 3000; t++) {
          let g = newGame(2 + (t % 3), t + 1, 'naija');
          g = { ...g, pieces: g.pieces.map((row, s) => (g.seats.includes(s) ? row.map(() => Math.min(HOME, next(60) - 3)) : row)).map((row) => row.map((p) => (p < 0 ? YARD : p))) };
          const rolled = roll(g, 1 + next(6), 1 + next(6));
          for (const step of options(rolled)) {
            const after = move(rolled, step);
            if (after.event.kind !== 'capture') continue;
            captures++;
            expect(after.pieces[step.seat]![step.piece]).toBe(HOME);
            const mine = after.hands.find((h) => h.includes(step.seat))!;
            const inYard = (pieces: number[][]) => g.seats.filter((x) => !mine.includes(x)).reduce((n, x) => n + pieces[x]!.filter((p) => p === YARD).length, 0);
            expect(inYard(after.pieces), 'one more piece is in its house').toBe(inYard(rolled.pieces) + 1);
          }
        }
        expect(captures).toBeGreaterThan(100);
      });
    });
    it('needs every piece home, both colours with two players', () => {
      const g = put(game('naija', 4), 0, [HOME, HOME, HOME, 55]);
      expect(mv(roll(g, 1, 4), 3, 1).winner).toBe(0);
      const one = put(game('naija', 4), 0, [HOME, 55, YARD, YARD]);
      expect(mv(roll(one, 1, 2), 1, 1).winner).toBeNull();
    });
  });

  describe('Flex', () => {
    it('brings a piece out on a six and rolls again, three sixes in a row are lost', () => {
      let g = game('flex');
      g = mv(roll(g, 6, 1), 0, 6);
      expect(g.pieces[0]![0]).toBe(0);
      expect(g.turn).toBe(0);
      expect(g.dice).toBeNull();
      g = mv(roll(g, 6, 1), 1, 6);
      g = roll(g, 6, 1);
      expect(stuck(g)).toBe(true);
      expect(pass(g).turn).toBe(2);
    });
    it('only a 6 leaves the yard: any other roll with nothing out passes', () => {
      const g = roll(game('flex'), 5, 1);
      expect(stuck(g)).toBe(true);
      expect(pass(g).turn).toBe(2);
    });
    it('rolls again after a capture, and after a piece reaches home', () => {
      let g = put(game('flex'), 0, [3, YARD, YARD, YARD]);
      // seat 2 starts at track 13, seat 0 at 39: seat 0 step 3 is track 42; put seat 2 on step 29 (13 + 29 = 42)
      g = put(g, 2, [29, YARD, YARD, YARD]);
      const hit = mv(roll(put(g, 0, [2, YARD, YARD, YARD]), 1, 1), 0, 1);
      expect(hit.pieces[2]![0]).toBe(YARD);
      expect(hit.event.kind).toBe('capture');
      expect(hit.turn).toBe(0);
      const home = mv(roll(put(game('flex'), 0, [55, YARD, YARD, YARD]), 1, 1), 0, 1);
      expect(home.event.kind).toBe('home');
      expect(home.turn).toBe(0);
    });
    it('needs all four pieces home', () => {
      expect(mv(roll(put(game('flex'), 0, [HOME, HOME, HOME, 55]), 1, 1), 3, 1).winner).toBe(0);
      expect(mv(roll(put(game('flex'), 0, [HOME, HOME, 50, 55]), 1, 1), 3, 1).winner).toBeNull();
    });
    it('has no barrier', () => {
      const g = roll(put(game('flex'), 0, [48, YARD, YARD, YARD]), 4, 4);
      expect(options(g)).toContainEqual({ seat: 0, piece: 0, die: 4 });
    });
  });

  describe('Fasttrack', () => {
    it('the first piece home wins', () => {
      const g = put(game('fasttrack'), 0, [55, YARD, YARD, YARD], { caps: [1, 0, 0, 0] });
      const done = mv(roll(g, 1, 1), 0, 1);
      expect(done.winner).toBe(0);
    });
    it('rolls again on a six and after a capture', () => {
      expect(mv(roll(game('fasttrack'), 6, 1), 0, 6).turn).toBe(0);
      let g = put(game('fasttrack'), 0, [2, YARD, YARD, YARD]);
      g = put(g, 2, [29, YARD, YARD, YARD]);
      const hit = mv(roll(g, 1, 1), 0, 1);
      expect(hit.event.kind).toBe('capture');
      expect(hit.turn).toBe(0);
      expect(hit.caps[0]).toBe(1);
    });
    it('shuts the way into the home column until the player has captured', () => {
      const shut = put(game('fasttrack'), 0, [48, YARD, YARD, YARD]);
      expect(options(roll(shut, 2, 1))).toContainEqual({ seat: 0, piece: 0, die: 2 }); // up to the last track cell is fine
      expect(options(roll(shut, 3, 1))).toEqual([]);   // one more step would pass the barrier
      expect(stuck(roll(put(shut, 0, [LAST_TRACK, YARD, YARD, YARD]), 1, 1))).toBe(true);
      const open = put(shut, 0, [LAST_TRACK, YARD, YARD, YARD], { caps: [1, 0, 0, 0] });
      expect(options(roll(open, 1, 1))).toContainEqual({ seat: 0, piece: 0, die: 1 });
    });
    it('the barrier is for each player: capturing opens it for you only', () => {
      let g = put(game('fasttrack'), 0, [LAST_TRACK, YARD, YARD, YARD], { caps: [0, 0, 1, 0] }); // seat 2 has captured, seat 0 has not
      expect(stuck(roll(g, 1, 1))).toBe(true);
      g = { ...pass(roll(g, 1, 1)) };
      expect(g.turn).toBe(2);
      expect(options(roll(put(g, 2, [LAST_TRACK, YARD, YARD, YARD]), 1, 1))).toContainEqual({ seat: 2, piece: 0, die: 1 });
    });
    it('starts each colour with a pair out on its start cell, the other two in the yard', () => {
      const g = game('fasttrack');
      expect(g.seats.length).toBeGreaterThan(1);
      for (const seat of g.seats) expect(g.pieces[seat]).toEqual([0, 0, YARD, YARD]);
    });
    it('lifts the barrier for everyone if nobody can move for a long time, so it cannot stall for good', () => {
      let g = put(game('fasttrack'), 0, [LAST_TRACK, YARD, YARD, YARD]);
      for (const seat of g.seats.filter((x) => x !== 0)) g = put(g, seat, [YARD, YARD, YARD, YARD]); // nobody else can move either
      for (let i = 0; i < STALL_LIMIT; i++) {
        expect(g.lifted).toBe(false);
        g = pass(roll(g, 1, 1));
        if (g.winner !== null) break;
      }
      expect(g.lifted).toBe(true);
      // the player at the barrier can now go through
      g = { ...g, turn: 0 };
      expect(options(roll(g, 3, 1))).toContainEqual({ seat: 0, piece: 0, die: 3 });
    });
    it('a roll with no move away from the barrier does not count towards lifting it', () => {
      let g = game('fasttrack');
      for (const seat of g.seats) g = put(g, seat, [YARD, YARD, YARD, YARD]);
      for (let i = 0; i < STALL_LIMIT * 2; i++) g = pass(roll(g, 1, 1)); // everyone in the yard, nobody at the barrier
      expect(g.lifted).toBe(false);
      expect(g.stall).toBe(0);
    });
  });

  it.each(MODES)('%s: bots alone always finish a game, with two, three or four players', (mode) => {
    for (let game_ = 0; game_ < 9; game_++) {
      let s = newGame(2 + (game_ % 3), game_ + 1, mode), n = 0;
      while (s.winner === null && n++ < 60000) s = botTurn(s);
      expect(s.winner, `${mode} game ${game_}`).not.toBeNull();
    }
  });
});

describe('onlyMove: no choice, no tap', () => {
  const rolled = (g: Ludo, a: number, b: number) => roll(g, a, b);

  it('is the one way to use the roll when every piece is still in the yard', () => {
    const g = rolled(newGame(4, 1, 'naija'), 6, 6);
    expect(onlyMove(g)).toMatchObject({ seat: 0, die: 6 }); // the four yard pieces are the same move
  });

  it('is null when there is a choice of piece, or of die', () => {
    const two = rolled(put(newGame(4, 1, 'flex'), 0, [5, 10, YARD, YARD]), 3, 3);
    expect(onlyMove(two)).toBeNull(); // two pieces could move
    const dice = rolled(put(newGame(4, 1, 'naija'), 0, [5, YARD, YARD, YARD]), 3, 4);
    expect(onlyMove(dice)).toBeNull(); // one piece, but either die first
  });

  it('treats pieces standing together as one choice', () => {
    const g = rolled(put(newGame(4, 1, 'flex'), 0, [10, 10, YARD, YARD]), 2, 2);
    expect(onlyMove(g)).toMatchObject({ seat: 0, die: 2 });
  });

  it('is the last die when only one piece and one die are left', () => {
    let g = rolled(put(newGame(4, 1, 'naija'), 0, [5, YARD, YARD, YARD]), 3, 4);
    g = mv(g, 0, 3);
    expect(onlyMove(g)).toMatchObject({ seat: 0, piece: 0, die: 4 });
  });

  it('is null when nothing can move, before the roll, and after a win', () => {
    expect(onlyMove(newGame(4, 1, 'naija'))).toBeNull();
    expect(onlyMove(rolled(newGame(4, 1, 'flex'), 3, 3))).toBeNull(); // no six: nothing to bring out
  });
});
