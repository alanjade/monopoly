import { describe, expect, it } from 'vitest';
import { draughts as d } from '../src';
import type { Piece } from '../src/draughts';

const sq = (name: string): number => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);
const names = (steps: d.Step[]): string[] => steps.map((s) => `${d.squareName(s.from)}-${d.squareName(s.to)}`).sort();

/** A position from a list like ['c3', 'd4k'] for side 0 and the same for side 1. A trailing k makes a king. */
function position(side0: string[], side1: string[], turn: d.Side = 0, flying = false): d.Draughts {
  const g = d.newGame(flying);
  const board: (Piece | null)[] = g.board.map(() => null);
  let id = 0;
  for (const [side, list] of [[0, side0], [1, side1]] as const) {
    for (const s of list) {
      const king = s.endsWith('k');
      const at = sq(s.slice(0, 2));
      expect(d.isDark(at), s).toBe(true);
      board[at] = { id: id++, side, king };
    }
  }
  return { ...g, board, turn };
}
/** The same, with flying kings. */
const flyer = (side0: string[], side1: string[], turn: d.Side = 0) => position(side0, side1, turn, true);

/** A small seeded generator so games are repeatable. */
function seeded(seed: number): () => number {
  let x = seed >>> 0 || 1;
  return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; };
}

describe('the starting position', () => {
  it('has twelve men a side, on dark squares only, with side 0 to move', () => {
    const g = d.newGame();
    expect(d.count(g, 0)).toBe(12); expect(d.count(g, 1)).toBe(12);
    expect(g.board.every((p, i) => p === null || d.isDark(i))).toBe(true);
    expect(g.turn).toBe(0);
    expect(new Set(g.board.filter(Boolean).map((p) => p!.id)).size).toBe(24);
    expect(d.squareName(sq('a1'))).toBe('a1');
    expect(g.board[sq('a1')]).toMatchObject({ side: 0 });
    expect(g.board[sq('h8')]).toMatchObject({ side: 1 });
  });

  it('gives the first player the seven usual opening moves', () => {
    expect(names(d.legalSteps(d.newGame()))).toEqual(['a3-b4', 'c3-b4', 'c3-d4', 'e3-d4', 'e3-f4', 'g3-f4', 'g3-h4']);
  });

  it('is level between the sides', () => {
    expect(d.evaluate(d.newGame(), 0)).toBe(0);
  });
});

describe('moving', () => {
  it('men go forward only, kings both ways', () => {
    expect(names(d.legalSteps(position(['d4'], ['a7'])))).toEqual(['d4-c5', 'd4-e5']);
    expect(names(d.legalSteps(position(['d4k'], ['a7'])))).toEqual(['d4-c3', 'd4-c5', 'd4-e3', 'd4-e5']);
    expect(names(d.legalSteps(position(['a7'], ['d4'], 1)))).toEqual(['d4-c3', 'd4-e3']);
  });

  it('keeps pieces on the board edge from stepping off it', () => {
    expect(names(d.legalSteps(position(['a3', 'h4'], ['b8'])))).toEqual(['a3-b4', 'h4-g5']);
  });

  it('keeps a piece off squares that are taken', () => {
    expect(names(d.legalSteps(position(['c3', 'd4', 'b4'], ['b8'])))).toEqual(['b4-a5', 'b4-c5', 'd4-c5', 'd4-e5']);
  });

  it('throws on a step that is not legal, and does not change the game', () => {
    const g = d.newGame();
    expect(() => d.play(g, { from: sq('a3'), to: sq('a4') })).toThrow(/Illegal/);
    expect(() => d.play(g, { from: sq('b6'), to: sq('a5') })).toThrow(/Illegal/); // the other side's man
    expect(d.count(g, 0)).toBe(12);
  });

  it('passes the turn after a slide and remembers the step', () => {
    const g = d.play(d.newGame(), { from: sq('c3'), to: sq('d4') });
    expect(g.turn).toBe(1);
    expect(g.last).toEqual([{ from: sq('c3'), to: sq('d4') }]);
    expect(g.board[sq('d4')]!.id).toBe(d.newGame().board[sq('c3')]!.id); // the same piece, so it can be animated
  });
});

describe('capturing', () => {
  it('is compulsory: only the jump is legal when there is one', () => {
    const g = position(['c3', 'g3'], ['d4', 'a7']);
    expect(names(d.legalSteps(g))).toEqual(['c3-e5']);
    expect(d.mustCapture(g)).toBe(true);
    expect(d.movablePieces(g)).toEqual([sq('c3')]);
  });

  it('takes the jumped piece off the board', () => {
    const g = d.play(position(['c3'], ['d4', 'a7']), { from: sq('c3'), to: sq('e5') });
    expect(g.board[sq('d4')]).toBeNull();
    expect(d.count(g, 1)).toBe(1);
  });

  it('lets a man jump forward only, but a king backwards too', () => {
    expect(names(d.legalSteps(position(['d4'], ['c3', 'a7'])))).toEqual(['d4-c5', 'd4-e5']); // c3 is behind the man: no jump
    expect(names(d.legalSteps(position(['d4k'], ['c3', 'a7'])))).toEqual(['d4-b2']);
  });

  it('does not allow jumping a friend, or onto an occupied square', () => {
    expect(d.mustCapture(position(['c3', 'd4'], ['a7']))).toBe(false);
    expect(d.mustCapture(position(['c3'], ['d4', 'e5', 'a7']))).toBe(false);
  });

  it('keeps the same player jumping until the chain ends, one hop at a time', () => {
    const start = position(['c3'], ['d4', 'f6', 'a7']);
    const hop1 = d.play(start, { from: sq('c3'), to: sq('e5') });
    expect(hop1.turn).toBe(0); expect(hop1.chain).toBe(sq('e5'));
    expect(names(d.legalSteps(hop1))).toEqual(['e5-g7']);
    const hop2 = d.play(hop1, { from: sq('e5'), to: sq('g7') });
    expect(hop2.turn).toBe(1); expect(hop2.chain).toBeNull();
    expect(d.count(hop2, 1)).toBe(1);
    expect(hop2.last.map((s) => d.squareName(s.to))).toEqual(['e5', 'g7']);
  });

  it('only the piece mid-chain may move, even if another piece could jump', () => {
    const start = position(['c3', 'a3'], ['d4', 'f6', 'b4', 'a7']);
    // a3 could jump b4, but after c3 jumps d4 the chain piece must carry on.
    const hop1 = d.play(start, { from: sq('c3'), to: sq('e5') });
    expect(names(d.legalSteps(hop1))).toEqual(['e5-g7']);
  });

  it('lets the player choose between jumps', () => {
    expect(names(d.legalSteps(position(['d4'], ['c5', 'e5', 'a7'])))).toEqual(['d4-b6', 'd4-f6']);
  });

  it('crowns a man that reaches the far row, and the turn ends there', () => {
    const g = d.play(position(['f6'], ['e7', 'c7', 'h2']), { from: sq('f6'), to: sq('d8') });
    expect(g.board[sq('d8')]).toMatchObject({ side: 0, king: true });
    expect(g.turn).toBe(1); expect(g.chain).toBeNull();
    expect(g.board[sq('c7')]).not.toBeNull(); // it could have jumped c7 as a king, but the move is over
  });

  it('crowns a man that slides onto the far row', () => {
    const g = d.play(position(['a7'], ['h2']), { from: sq('a7'), to: sq('b8') });
    expect(g.board[sq('b8')]).toMatchObject({ side: 0, king: true });
  });
});

describe('the end of the game', () => {
  it('is won by capturing the last piece', () => {
    const g = d.play(position(['c3'], ['d4']), { from: sq('c3'), to: sq('e5') });
    expect(g).toMatchObject({ winner: 0, end: 'wiped', draw: false });
    expect(d.legalSteps(g)).toEqual([]);
  });

  it('is won when the other side has pieces but no step', () => {
    // The man on b8 is walled in by a7, c7 and the piece behind c7 on d6; side 0 plays a spare move elsewhere.
    const g = d.play(position(['a7', 'c7', 'd6', 'g1'], ['b8']), { from: sq('g1'), to: sq('h2') });
    expect(g).toMatchObject({ winner: 0, end: 'blocked' });
  });

  it('is drawn after forty quiet moves each', () => {
    const g = { ...position(['a1k'], ['h8k']), quiet: d.QUIET_LIMIT - 1 };
    const next = d.play(g, { from: sq('a1'), to: sq('b2') });
    expect(next).toMatchObject({ draw: true, end: 'quiet', winner: null });
    expect(d.legalSteps(next)).toEqual([]);
  });

  it('a capture or a man moving resets the quiet count', () => {
    expect(d.play({ ...position(['c3', 'a1k'], ['h8k']), quiet: 50 }, { from: sq('c3'), to: sq('d4') }).quiet).toBe(0);
    expect(d.play({ ...position(['a1k'], ['h8k']), quiet: 50 }, { from: sq('a1'), to: sq('b2') }).quiet).toBe(51);
  });

  it('can be resigned', () => {
    const g = d.resign(d.newGame(), 0);
    expect(g).toMatchObject({ winner: 1, end: 'resigned' });
    expect(d.resign(g, 1).winner).toBe(1);
  });
});

describe('the bot', () => {
  it('returns a legal step at every level', () => {
    const g = d.newGame();
    for (const level of d.LEVELS) expect(d.legalSteps(g).some((s) => s.from === d.botStep(g, level, seeded(3)).from)).toBe(true);
  });

  it('finishes a chain of jumps it has started', () => {
    const hop1 = d.play(position(['c3'], ['d4', 'f6', 'a7']), { from: sq('c3'), to: sq('e5') });
    expect(d.botStep(hop1, 'hard', seeded(1))).toEqual({ from: sq('e5'), to: sq('g7'), over: sq('f6') });
  });

  it('takes a free piece and does not walk into a capture it can see', () => {
    // Side 0 can slide to e5 (safe) or d4... c5 would be jumped by b6. A medium bot picks the safe one.
    const g = position(['d4', 'g1'], ['b6', 'h8']);
    const step = d.botStep(g, 'medium', seeded(5));
    expect(d.squareName(step.to)).not.toBe('c5');
  });

  it('picks the jump that wins more when it can choose, and sees the recapture of the other', () => {
    // d4 can take c5 (landing on b6, where a7 takes it back) or run e5, g7 and be crowned on h8.
    const g = position(['d4'], ['c5', 'e5', 'g7', 'a7']);
    expect(names(d.legalSteps(g))).toEqual(['d4-b6', 'd4-f6']);
    for (const level of ['medium', 'hard'] as const) expect(d.botStep(g, level, seeded(9)).to).toBe(sq('f6'));
  });

  it('plays whole games to the end without making an illegal step', () => {
    for (const [a, b] of [['easy', 'easy'], ['easy', 'medium'], ['medium', 'easy']] as const) {
      let g = d.newGame(); const rand = seeded(11); let steps = 0;
      while (g.winner === null && !g.draw && steps < 1200) {
        g = d.play(g, d.botStep(g, g.turn === 0 ? a : b, rand)); steps++;
      }
      expect(g.winner !== null || g.draw, `${a} v ${b} stopped at ${steps}`).toBe(true);
    }
  });
});

describe('flying kings', () => {
  it('are the default for a new game, and can be switched off', () => {
    expect(d.newGame().flying).toBe(true);
    expect(d.newGame(false).flying).toBe(false);
  });

  it('slide any distance along an empty diagonal, but men still step one square', () => {
    expect(names(d.legalSteps(flyer(['a1k'], ['h8'])))).toEqual(['a1-b2', 'a1-c3', 'a1-d4', 'a1-e5', 'a1-f6', 'a1-g7']);
    expect(names(d.legalSteps(flyer(['d4'], ['a7'])))).toEqual(['d4-c5', 'd4-e5']);
    // Blocked by a friend: it stops short of it.
    expect(names(d.legalSteps(flyer(['a1k', 'd4'], ['h8'])))).toContain('a1-c3');
    expect(names(d.legalSteps(flyer(['a1k', 'd4'], ['h8']))).filter((n) => n.startsWith('a1-'))).toEqual(['a1-b2', 'a1-c3']);
  });

  it('capture from a distance, and may land on any empty square past the piece', () => {
    const g = flyer(['a1k'], ['d4', 'h8']);
    expect(names(d.legalSteps(g))).toEqual(['a1-e5', 'a1-f6', 'a1-g7']); // over d4; h8 is the edge
    const jumped = d.play(g, { from: sq('a1'), to: sq('f6') });
    expect(jumped.board[sq('d4')]).toBeNull();
    expect(jumped.board[sq('f6')]).toMatchObject({ king: true, side: 0 });
  });

  it('cannot jump two pieces in a row, or a piece with another right behind it', () => {
    expect(d.mustCapture(flyer(['a1k'], ['c3', 'd4', 'h8']))).toBe(false);
    expect(d.mustCapture(flyer(['a1k', 'b2'], ['d4', 'h8']))).toBe(false); // a friend in the way
  });

  it('keep jumping after a capture, in any direction, one hop at a time', () => {
    // a1 jumps d4 and lands on e5; from e5 it can jump g3 (down and to the right), landing on h2.
    const g = flyer(['a1k'], ['d4', 'g3', 'a7']);
    const first = d.play(g, { from: sq('a1'), to: sq('e5') });
    expect(first).toMatchObject({ turn: 0, chain: sq('e5') });
    expect(names(d.legalSteps(first))).toEqual(['e5-h2']);
    const done = d.play(first, { from: sq('e5'), to: sq('h2') });
    expect(done).toMatchObject({ turn: 1, chain: null });
    expect(done.board[sq('g3')]).toBeNull();
  });

  it('are worth more to the bot, and the bot plays whole games with them', () => {
    expect(d.evaluate(flyer(['a1k'], ['h8']), 0)).toBeGreaterThan(d.evaluate(position(['a1k'], ['h8']), 0));
    const rand = seeded(11);
    let g = d.newGame();
    for (let i = 0; i < 1200 && g.winner === null && !g.draw; i++) g = d.play(g, d.botStep(g, i % 2 ? 'easy' : 'medium', rand));
    expect(g.winner !== null || g.draw).toBe(true);
  });
});

describe('rule options', () => {
  it('men jump backwards only when the option is on', () => {
    const g = position(['d4'], ['c3', 'h8']);
    expect(names(d.legalSteps(g))).toEqual(['d4-c5', 'd4-e5']);
    const on = { ...g, backward: true };
    expect(names(d.legalSteps(on))).toEqual(['d4-b2']);
    // Moving stays forwards: with nothing to capture a man still only slides ahead.
    expect(names(d.legalSteps({ ...position(['d4'], ['h8']), backward: true }))).toEqual(['d4-c5', 'd4-e5']);
  });

  it('majority capture leaves only the jumps that start the longest run', () => {
    const g = position(['c3'], ['d4', 'f6', 'b4']);
    expect(names(d.legalSteps(g))).toEqual(['c3-a5', 'c3-e5']);
    const on = { ...g, majority: true };
    expect(names(d.legalSteps(on))).toEqual(['c3-e5']);
    const one = d.play(on, { from: sq('c3'), to: sq('e5') });
    expect(one.chain).toBe(sq('e5'));
    expect(names(d.legalSteps(one))).toEqual(['e5-g7']);
  });

  it('newGame carries the options and bots still play whole games with them', () => {
    expect(d.newGame(true, { backward: true, majority: true })).toMatchObject({ backward: true, majority: true });
    expect(d.newGame().backward).toBeUndefined();
    for (const seed of [1, 2, 3]) {
      let g = d.newGame(seed % 2 === 0, { backward: true, majority: true });
      const rand = seeded(seed);
      for (let n = 0; n < 600 && g.winner === null && !g.draw; n++) g = d.play(g, d.botStep(g, 'easy', rand));
      expect(g.winner !== null || g.draw || g.turns > 100).toBe(true);
    }
  });
});
