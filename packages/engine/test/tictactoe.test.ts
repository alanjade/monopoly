import { describe, expect, it } from 'vitest';
import * as ttt from '../src/tictactoe';

const run = (mode: ttt.Mode, ...moves: number[]) => moves.reduce(ttt.play, ttt.newGame(mode));
const after = (...moves: number[]) => run('classic', ...moves);

describe('tic-tac-toe', () => {
  it('finds a winner and stops the game', () => {
    const g = after(0, 3, 1, 4, 2);
    expect(g.winner).toBe(0);
    expect(g.line).toEqual([0, 1, 2]);
    expect(ttt.legalMoves(g)).toEqual([]);
  });
  it('calls a full board with no line a draw', () => {
    expect(after(0, 1, 2, 4, 3, 5, 7, 6, 8).draw).toBe(true);
  });
  it('ignores a taken cell', () => {
    const g = after(4);
    expect(ttt.play(g, 4)).toBe(g);
  });
  it('medium blocks a line', () => {
    expect(ttt.botMove(after(0, 4, 1), 'medium')).toBe(2);
  });
  it('vanishing removes the oldest mark on the fourth placement', () => {
    const g = run('vanishing', 0, 3, 1, 4, 8, 6);
    expect(ttt.fading(g)).toBe(0);
    const next = ttt.play(g, 2);
    expect(next.cells[0]).toBeNull();
    expect(next.winner).toBeNull();
  });
  it('misere gives the game to the other side on three in a row', () => {
    expect(run('misere', 0, 3, 1, 4, 2).winner).toBe(1);
  });
  it('5x5 needs four in a row', () => {
    expect(run('big', 0, 5, 1, 6, 2).winner).toBeNull();
    expect(run('big', 0, 5, 1, 6, 2, 7, 3).winner).toBe(0);
  });
  it('hard takes a win and blocks one on 5x5', () => {
    expect(ttt.botMove(run('big', 0, 5, 1, 6, 2, 7), 'hard', () => 0)).toBe(3);
    expect(ttt.botMove(run('big', 0, 5, 1, 6, 2), 'hard', () => 0)).toBe(3);
  });
  it('every mode and level returns a free cell', () => {
    for (const mode of ttt.MODES) for (const level of ['easy', 'medium', 'hard'] as const) {
      expect(ttt.newGame(mode).cells[ttt.botMove(ttt.newGame(mode), level)]).toBeNull();
    }
  }, 60_000);
  it('draws a vanishing game at the move limit', () => {
    const g = { ...ttt.newGame('vanishing'), moves: ttt.VANISHING_LIMIT - 1 };
    expect(ttt.play(g, 0).draw).toBe(true);
  });
  it('hard never loses, whatever is played against it', () => {
    const walk = (g: ttt.TicTacToe, bot: ttt.Side) => {
      if (g.winner !== null || g.draw) { expect(g.winner).not.toBe(1 - bot); return; }
      if (g.turn === bot) walk(ttt.play(g, ttt.botMove(g, 'hard', () => 0)), bot);
      else for (const m of ttt.legalMoves(g)) walk(ttt.play(g, m), bot);
    };
    walk(ttt.newGame(), 0);
    walk(ttt.newGame(), 1);
  }, 60_000);
});
