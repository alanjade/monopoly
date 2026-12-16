// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import DraughtsGame from '@/components/DraughtsGame';
import GamePicker from '@/components/GamePicker';
import { loadDraughts } from '@/lib/draughts-session';
import { newGame } from '@/lib/draughts';
import * as draughts from '@/lib/draughts';
import type { Draughts, Piece } from '@/lib/draughts';

const KEY = 'lagos-tycoon:draughts';
const sq = (name: string): number => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.localStorage.clear(); });

/** A game from lists of squares: 'c3' is a man, 'c3k' a king. */
function position(side0: string[], side1: string[], turn: 0 | 1 = 0): Draughts {
  const g = newGame();
  const board: (Piece | null)[] = g.board.map(() => null);
  let id = 0;
  for (const [side, list] of [[0, side0], [1, side1]] as const) for (const s of list) board[sq(s)] = { id: id++, side, king: s.endsWith('k') };
  return { ...g, board, turn };
}
const save = (g: Draughts, setup: Partial<{ vs: 'bot' | 'two'; you: 0 | 1; names: [string, string]; level: 'easy' | 'medium' | 'hard' }> = {}) =>
  window.localStorage.setItem(KEY, JSON.stringify({ g, setup: { vs: 'bot', you: 0, names: ['You', 'Bisi'], level: 'medium', ...setup }, savedAt: 1 }));
const resume = () => { render(<DraughtsGame />); fireEvent.click(screen.getByRole('button', { name: 'Continue game' })); };
const piece = (name: string) => screen.getByRole('button', { name });
const read = () => loadDraughts()!;

describe('the game picker', () => {
  it('links to Draughts beside the other games, and says when one is saved', () => {
    render(<GamePicker />);
    expect(screen.getByRole('link', { name: /Draughts/ }).getAttribute('href')).toBe('/draughts');
    expect(screen.queryByText('Game saved')).toBeNull();
    cleanup();
    save(newGame());
    render(<GamePicker />);
    expect(within(screen.getByRole('link', { name: /Draughts/ })).getByText('Game saved')).toBeTruthy();
  });
});

describe('flying kings', () => {
  it('are the default in setup, can be switched off, and are saved with the game', () => {
    render(<DraughtsGame />);
    const flying = screen.getByRole('button', { name: 'Flying kings' }), stepping = screen.getByRole('button', { name: 'One-step kings' });
    expect(flying.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/A king flies/)).toBeTruthy();
    fireEvent.click(stepping);
    expect(screen.getByText(/A king moves one square diagonally in any direction/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(read().g.flying).toBe(false);
  });

  it('lets a king slide the whole diagonal, and jump from afar', () => {
    save({ ...position(['a1k'], ['d4', 'h8']), flying: true });
    resume();
    // The capture is compulsory: only the jumps over d4 are offered, landing on any empty square past it.
    fireEvent.click(piece('Jump to f6'));
    expect(read().g.board[sq('f6')]).toMatchObject({ king: true });
    expect(read().g.board[sq('d4')]).toBeNull();
  });

  it('shows the one-step rule for a game saved before the option existed', () => {
    const { flying: _f, ...old } = { ...position(['a1k'], ['h8']), flying: false };
    save(old as Draughts);
    resume();
    fireEvent.click(screen.getByRole('button', { name: 'Rules' }));
    expect(screen.getByText(/A king moves one square diagonally in any direction/)).toBeTruthy();
  });
});

describe('undo against the bot', () => {
  const undo = () => screen.getByRole('button', { name: 'Undo' }) as HTMLButtonElement;

  it('remembers the board before your turn, takes your move and the bot reply back, and is saved with the game', () => {
    save(newGame());
    resume();
    expect(undo().disabled).toBe(true);
    fireEvent.click(piece('Green man on c3')); fireEvent.click(piece('Move to d4'));
    expect(read().undo).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(700); }); // the bot answers
    expect(read().g.turns).toBe(2);
    fireEvent.click(undo());
    expect(read().g.turns).toBe(0);
    expect(read().undo).toHaveLength(0);
    expect(piece('Green man on c3')).toBeTruthy();
    expect(undo().disabled).toBe(true);
  });

  it('goes back one turn at a time through a saved history', () => {
    const one = draughts.play(newGame(), { from: sq('c3'), to: sq('d4') });
    save(newGame());
    const raw = JSON.parse(window.localStorage.getItem(KEY)!);
    window.localStorage.setItem(KEY, JSON.stringify({ ...raw, g: { ...one, turn: 0, turns: 2 }, undo: [newGame(), { ...one, turn: 0, turns: 2 }] }));
    resume();
    fireEvent.click(undo());
    expect(read().undo).toHaveLength(1);
    fireEvent.click(undo());
    expect(read().undo).toHaveLength(0);
    expect(read().g.turns).toBe(0);
  });

  it('goes back before the whole turn when you undo in the middle of a double jump', () => {
    save(position(['c3'], ['d4', 'f6', 'a7']));
    resume();
    fireEvent.click(piece('Jump to e5'));
    expect(screen.getByRole('status').textContent).toBe('Keep jumping');
    fireEvent.click(undo());
    expect(piece('Green man on c3')).toBeTruthy();
    expect(read().g.chain).toBeNull();
  });

  it('is not offered when two people share the phone', () => {
    save(newGame(), { vs: 'two' });
    resume();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });
});

describe('starting a game', () => {
  it('opens on a setup screen with the rules, and starts with the first player to move', () => {
    render(<DraughtsGame />);
    expect(screen.getByRole('heading', { name: 'Draughts' })).toBeTruthy();
    expect(screen.getByText('How Draughts works')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(screen.getByRole('group', { name: 'Draughts board' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Your turn');
    // The four front men on the home side can move.
    expect(screen.getAllByRole('button', { name: /^Green man on/ }).map((b) => b.getAttribute('aria-label')).sort()).toEqual(['Green man on a3', 'Green man on c3', 'Green man on e3', 'Green man on g3']);
  });

  it('can be set up to play second, with the board turned round', () => {
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Gold, moves second' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(screen.getByRole('status').textContent).toBe('Bisi is thinking…');   // the names follow the people: Bisi is green now
    act(() => { vi.advanceTimersByTime(800); });
    expect(read().g.turns).toBe(1);                 // green (the bot) has moved
    expect(read().setup.names).toEqual(['Bisi', 'You']);
    expect(screen.getByRole('status').textContent).toBe('Your turn');
    expect(screen.getAllByRole('button', { name: /^Gold man on/ }).length).toBeGreaterThan(0);
  });
});

describe('moving', () => {
  it('select a piece, see where it can go, move it, and the bot answers', () => {
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(piece('Green man on c3'));
    expect(screen.getAllByRole('button', { name: /^Move to/ }).map((b) => b.getAttribute('aria-label')).sort()).toEqual(['Move to b4', 'Move to d4']);
    fireEvent.click(piece('Move to d4'));
    expect(read().g.turns).toBe(1);
    expect(screen.getByRole('status').textContent).toBe('Bisi is thinking…');
    expect(screen.queryAllByRole('button', { name: /^Green man on/ })).toHaveLength(0);   // nothing is tappable while the bot thinks
    act(() => { vi.advanceTimersByTime(800); });
    expect(read().g.turns).toBe(2);
    expect(read().g.turn).toBe(0);
    expect(screen.getByRole('status').textContent).toMatch(/^(Your turn|You must capture)$/);   // the bot may have offered a trade
  });

  it('tapping the board square also moves the selected piece, and another piece changes the selection', () => {
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(piece('Green man on a3'));
    expect(screen.getAllByRole('button', { name: /^Move to/ })).toHaveLength(1);
    fireEvent.click(piece('Green man on e3'));
    expect(screen.getAllByRole('button', { name: /^Move to/ }).map((b) => b.getAttribute('aria-label')).sort()).toEqual(['Move to d4', 'Move to f4']);
    fireEvent.click(piece('Green man on e3'));       // tapping it again puts it down
    expect(screen.queryAllByRole('button', { name: /^Move to/ })).toHaveLength(0);
  });

  it('makes a capture compulsory and says so', () => {
    save(position(['c3', 'g3'], ['d4', 'a7']));
    resume();
    expect(screen.getByRole('status').textContent).toBe('You must capture');
    expect(screen.getAllByRole('button', { name: /^Green man on/ }).map((b) => b.getAttribute('aria-label'))).toEqual(['Green man on c3']);
    // The only piece that can move is already picked, and its only move is a jump.
    fireEvent.click(piece('Jump to e5'));
    expect(read().g.board[sq('d4')]).toBeNull();
    expect(read().g.board[sq('e5')]).toMatchObject({ side: 0 });
  });

  it('keeps the same piece jumping, hop by hop, until the chain ends', () => {
    save(position(['c3'], ['d4', 'f6', 'a7']));
    resume();
    fireEvent.click(piece('Jump to e5'));
    expect(screen.getByRole('status').textContent).toBe('Keep jumping');
    expect(read().g.chain).toBe(sq('e5'));
    fireEvent.click(piece('Jump to g7'));
    expect(read().g.chain).toBeNull();
    expect(read().g.turn).toBe(1);
    expect(read().g.board[sq('g7')]).toMatchObject({ side: 0 });
  });

  it('crowns a man that reaches the far row, and draws the crown', () => {
    save(position(['a7'], ['h2']), { vs: 'two', names: ['Tunde', 'Bisi'] });
    resume();
    expect(document.querySelectorAll('.dr-piece path')).toHaveLength(0);
    fireEvent.click(piece('Move to b8'));
    expect(read().g.board[sq('b8')]).toMatchObject({ side: 0, king: true });
    expect(document.querySelectorAll('.dr-piece path')).toHaveLength(1);
  });
});

describe('two players on one phone', () => {
  it('is Green and Gold unless they give names, with no bot to answer', () => {
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Two players' }));
    expect((screen.getByLabelText('Name of the Green player') as HTMLInputElement).value).toBe('');
    expect(screen.queryByRole('group', { name: 'Bot level' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(screen.getByRole('status').textContent).toBe('Green’s turn');
    fireEvent.click(piece('Green man on c3'));
    fireEvent.click(piece('Move to d4'));
    expect(screen.getByRole('status').textContent).toBe('Gold’s turn');
    act(() => { vi.advanceTimersByTime(3000); });
    expect(read().g.turns).toBe(1);                 // nobody plays Gold's move for them
    expect(screen.getAllByRole('button', { name: /^Gold man on/ }).length).toBeGreaterThan(0);
  });

  it('uses the names they give, and can flip the board', () => {
    save(newGame(), { vs: 'two', names: ['Tunde', 'Bisi'] });
    resume();
    expect(screen.getByRole('status').textContent).toBe('Tunde’s turn');
    fireEvent.click(screen.getByRole('button', { name: 'Flip board' }));
    expect(screen.getByRole('button', { name: 'Flip board' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('group', { name: 'Bot level' })).toBeNull();
  });
});

describe('the bot level', () => {
  it('can be changed during the game and is saved', () => {
    save(newGame());
    resume();
    const group = screen.getByRole('group', { name: 'Bot level' });
    expect(within(group).getByRole('button', { name: 'Medium' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: 'Hard' }));
    expect(read().setup.level).toBe('hard');
    expect(within(group).getByRole('button', { name: 'Hard' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('rules, resigning and the end of a game', () => {
  it('shows the rules in a dialog and closes it', () => {
    save(newGame());
    resume();
    fireEvent.click(screen.getByRole('button', { name: 'Rules' }));
    const dialog = screen.getByRole('dialog', { name: 'How Draughts works' });
    expect(within(dialog).getByText(/Capturing is compulsory/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks before resigning, then shows the result, and Back goes to the Draughts start screen', () => {
    save(newGame());
    resume();
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Resign this game?' })).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    act(() => { vi.advanceTimersByTime(800); });
    const over = screen.getByRole('dialog', { name: 'Bisi wins!' });
    expect(within(over).getByText('Resigned')).toBeTruthy();
    expect(window.localStorage.getItem(KEY)).toBeNull();      // a finished game is not kept
    fireEvent.click(within(over).getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('button', { name: 'Start game' })).toBeTruthy();   // Draughts' own start screen, not the games list
  });

  it('shows who won when the last piece is taken, and Play again starts afresh', () => {
    save(position(['c3'], ['d4']));
    resume();
    fireEvent.click(piece('Jump to e5'));
    act(() => { vi.advanceTimersByTime(800); });
    const over = screen.getByRole('dialog', { name: 'You wins!' });
    expect(within(over).getByText('No pieces left')).toBeTruthy();
    fireEvent.click(within(over).getByRole('button', { name: 'Play again' }));
    expect(screen.getByRole('status').textContent).toBe('Your turn');
    expect(screen.getAllByRole('button', { name: /^Green man on/ })).toHaveLength(4);
  });

  it('keeps a game in progress for Continue', () => {
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(piece('Green man on c3'));
    fireEvent.click(piece('Move to d4'));
    cleanup();
    render(<DraughtsGame />);
    expect(screen.getByRole('button', { name: 'New game' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(read().g.turns).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole('group', { name: 'Draughts board' })).toBeTruthy();
  });

  it('ignores a damaged save', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ g: { board: [] }, setup: {}, savedAt: 1 }));
    render(<DraughtsGame />);
    expect(screen.getByRole('button', { name: 'Start game' })).toBeTruthy();
  });
});

describe('local rules', () => {
  it('are off by default, show in the rules when chosen, and are saved with the game', () => {
    render(<DraughtsGame />);
    const back = screen.getByRole('button', { name: 'Men capture backwards' }), most = screen.getByRole('button', { name: 'Take the most pieces' });
    expect(back.getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByText(/jump backwards to capture/)).toBeNull();
    fireEvent.click(back); fireEvent.click(most);
    expect(screen.getByText(/jump backwards to capture/)).toBeTruthy();
    expect(screen.getByText(/longest run of captures/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(read().g).toMatchObject({ backward: true, majority: true });
    expect(read().setup).toMatchObject({ backward: true, majority: true });
  });
});
