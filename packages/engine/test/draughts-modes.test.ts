import { describe, expect, it } from 'vitest';
import * as d from '../src/draughts';
import { emptyLobby, setDraughtsMode, toPublic } from '../src/lobby';

const at = (row: number, col: number, size: number) => row * size + col;
const put = (mode: d.Mode, pieces: [number, number, d.Side][]): d.Draughts => {
  const g = d.newGame(true, d.MODES[mode]);
  const n = d.sizeOf(g.board);
  const board: (d.Piece | null)[] = g.board.map(() => null);
  pieces.forEach(([r, c, side], id) => { board[at(r, c, n)] = { id, side, king: false }; });
  return { ...g, board };
};

describe('draughts modes', () => {
  it('sets up each board', () => {
    expect(d.count(d.newGame(true, d.MODES.naija), 0)).toBe(20);
    expect(d.count(d.newGame(true, d.MODES.canadian), 1)).toBe(30);
    const g = d.newGame(true, d.MODES.naija);
    expect(g.board[at(9, 9, 10)]).not.toBeNull();
  });

  // A man jumps onto the far row, with a second capture going back down.
  const run: [number, number, d.Side][] = [[2, 1, 0], [1, 2, 1], [1, 4, 1], [7, 0, 1]];
  const first = (mode: d.Mode) => d.play(put(mode, run), { from: at(2, 1, 8), to: at(0, 3, 8) });

  it('pass: stays a man while it can jump on, and captures leave at the end', () => {
    const g = first('brazilian');
    expect(g.board[at(0, 3, 8)]!.king).toBe(false);
    expect(g.board[at(1, 2, 8)]).not.toBeNull();
    const end = d.play(g, { from: at(0, 3, 8), to: at(2, 5, 8) });
    expect(d.count(end, 1)).toBe(1);
    expect(end.board[at(2, 5, 8)]!.king).toBe(false);
    expect(end.taken).toBeUndefined();
  });

  it('promote: is a king at once', () => {
    expect(first('russian').board[at(0, 3, 8)]!.king).toBe(true);
  });
});

describe('draughts mode in the lobby', () => {
  it('lets only the host pick, and ignores unknown modes', () => {
    const l = { ...emptyLobby(), game: 'draughts' as const, hostId: 1 };
    expect(() => setDraughtsMode(l, 2, 'naija')).toThrow();
    setDraughtsMode(l, 1, 'naija');
    expect(toPublic(l, 'ABC123').draughts).toBe('naija');
    setDraughtsMode(l, 1, 'toString');
    expect(toPublic(l, 'ABC123').draughts).toBe('classic');
  });
});
