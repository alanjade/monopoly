import { describe, expect, it } from 'vitest';
import * as ttt from '../src/tictactoe';

const after = (...moves: number[]) => moves.reduce(ttt.play, ttt.newGame());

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
