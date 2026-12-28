// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import TicTacToeGame from '@/components/TicTacToeGame';
import { TTT_STEPS, TicTacToeTutorial } from '@/components/TicTacToeTutorial';
import { loadTicTacToe } from '@/lib/tictactoe-session';
import { tictactoe as ttt } from '@lagos/engine';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
afterEach(() => { cleanup(); window.localStorage.clear(); });

it('saves an unfinished game and offers to carry on', () => {
  render(<TicTacToeGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Two players' }));
  fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
  fireEvent.click(screen.getByRole('button', { name: '5' }));
  expect(loadTicTacToe()!.g.cells[4]).toBe(0);
  cleanup();
  render(<TicTacToeGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
  expect(screen.getByRole('button', { name: '5 X' })).toBeTruthy();
});

it('every tutorial step can be done as asked', () => {
  for (const step of TTT_STEPS) for (const cell of step.pick ?? []) expect(ttt.play(step.start(), cell).last).toBe(cell);
  expect(ttt.play(TTT_STEPS[0]!.start(), 2).winner).toBe(0);
  expect(ttt.play(TTT_STEPS[2]!.start(), 7).winner).toBe(0);
  expect(ttt.play(TTT_STEPS[4]!.start(), 8).winner).toBe(0);
});

it('walks to the end of the tutorial', () => {
  const done = vi.fn();
  render(<TicTacToeTutorial onDone={done} />);
  for (const step of TTT_STEPS) {
    if (step.pick) fireEvent.click(screen.getByRole('button', { name: String(step.pick[0]! + 1) }));
    fireEvent.click(screen.getByRole('button', { name: /^(Next|Close|Done)/ }));
  }
  expect(done).toHaveBeenCalled();
});
