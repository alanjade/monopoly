// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoGame from '@/components/LudoGame';
import { defaultConfig, loadLudo } from '@/lib/ludo-session';
import { newGame } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';

// Reduced motion: pieces jump, so these tests can act straight after a move. Walking has its own tests.
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); window.localStorage.clear(); });

const start = () => { render(<LudoGame />); fireEvent.click(screen.getByRole('button', { name: 'Start game' })); };
const status = () => document.querySelector('.lg-status')!.textContent;
const rollBtn = () => screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement;

describe('Ludo setup', () => {
  it('starts on a setup screen with you against three bots, and needs at least one person', () => {
    render(<LudoGame />);
    expect(screen.getByRole('heading', { name: 'Set up Ludo' })).toBeTruthy();
    expect(screen.getAllByRole('textbox')).toHaveLength(4);
    fireEvent.click(screen.getByRole('button', { name: '2 players' }));
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Bot' })[0]!); // turn the only person into a bot
    expect((screen.getByRole('button', { name: 'Start game' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Pick at least one person');
  });
});

describe('Ludo game', () => {
  it('shows the board, four players, and a Roll button for you', () => {
    start();
    expect(screen.getByRole('group', { name: 'Ludo board' })).toBeTruthy();
    for (const n of ['Bisi', 'Emeka', 'Zainab']) expect(screen.getByText(n)).toBeTruthy();
    expect(rollBtn().disabled).toBe(false);
    expect(status()).toBe('Your turn: roll the dice');
  });

  it('double six: a piece leaves the yard, runs the second die, then you roll again', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99); // always a 6
    start();
    fireEvent.click(rollBtn());
    expect(status()).toBe('Tap a die, then a glowing piece');
    const pieces = screen.getAllByRole('button', { name: /piece/ });
    expect(pieces).toHaveLength(4);
    fireEvent.click(pieces[0]!);
    expect(screen.getByRole('button', { name: 'Die showing 6, used' })).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: /piece/ })[0]!);
    expect(status()).toBe('Double six! Roll again.');
    expect(rollBtn().disabled).toBe(false);
  });

  it('a roll with no move is shown, then the turn passes to a bot', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0); // always a 1: nothing can leave the yard
    start();
    fireEvent.click(rollBtn());
    expect(status()).toBe('No move possible. The turn passes.');
    act(() => { vi.advanceTimersByTime(1200); });
    expect(status()).toContain('Bisi');
    expect(rollBtn().disabled).toBe(true);
  });

  it('tapping a die changes which pieces can move by it', () => {
    window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({
      g: { pieces: [[10, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]], seats: [0, 1, 2, 3], hands: [[0], [1], [2], [3]], turn: 0, dice: [2, 6], left: [2, 6], bonus: false, doubles: 0, winner: null, rng: 1, event: { kind: 'none', seat: 0 } },
      cfg: ['You', 'Bisi', 'Emeka', 'Zainab'].map((name, i) => ({ name, bot: i > 0 })), level: 'balanced', savedAt: 1,
    }));
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(screen.getAllByRole('button', { name: /piece/ })).toHaveLength(1); // only the piece out can use the 2
    fireEvent.click(screen.getByRole('button', { name: 'Die showing 6' }));
    expect(screen.getAllByRole('button', { name: /piece/ })).toHaveLength(4);
  });

  it('carries over a game saved with one die', () => {
    window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({
      g: { pieces: [[10, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]], seats: [0, 1, 2, 3], turn: 0, dice: 4, sixes: 0, winner: null, rng: 1, event: { kind: 'none', seat: 0 } },
      cfg: ['You', 'Bisi', 'Emeka', 'Zainab'].map((name) => ({ name, bot: false })), level: 'balanced', savedAt: 1,
    }));
    expect(loadLudo()?.g).toMatchObject({ dice: null, left: [], doubles: 0 });
    expect(loadLudo()?.g.pieces[0]![0]).toBe(10);
  });

  it('lets you pick the bot level before the game starts, and not after', () => {
    render(<LudoGame />);
    expect(screen.getByRole('button', { name: 'Balanced' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Aggressive' }));
    expect(screen.getByRole('button', { name: 'Aggressive' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(screen.queryByRole('group', { name: 'Bot level' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cautious' })).toBeNull();
    expect(loadLudo()!.level).toBe('aggressive');
  });
});

describe('Ludo pass and play, saving', () => {
  it('two people share the phone: the roll button passes to the next person by name', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0); // always a 1
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: '2 players' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Person' })[1]!);
    fireEvent.change(screen.getAllByRole('textbox')[0]!, { target: { value: 'Ada' } });
    fireEvent.change(screen.getAllByRole('textbox')[1]!, { target: { value: 'Tunde' } });
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(status()).toBe('Ada: roll the dice');
    fireEvent.click(rollBtn());
    act(() => { vi.advanceTimersByTime(1200); });
    expect(status()).toBe('Tunde: roll the dice');
    expect(rollBtn().disabled).toBe(false); // a person, not a bot, so no waiting
  });

  it('saves the game and offers Continue next time', () => {
    start();
    expect(loadLudo()?.g.seats).toEqual([0, 1, 2, 3]);
    cleanup();
    render(<LudoGame />);
    expect(screen.getByRole('button', { name: 'Continue game' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(screen.getByRole('group', { name: 'Ludo board' })).toBeTruthy();
    cleanup();
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'New game' }));
    expect(screen.getByRole('heading', { name: 'Set up Ludo' })).toBeTruthy();
    expect(loadLudo()).toBeNull();
  });

  it('ignores a damaged save', () => {
    window.localStorage.setItem('lagos-tycoon:ludo', '{"g":{"pieces":[1]},"cfg":[]}');
    render(<LudoGame />);
    expect(screen.getByRole('heading', { name: 'Set up Ludo' })).toBeTruthy();
  });
});

const KEY = 'lagos-tycoon:ludo';
/** Continue a saved game: the person (green) to move, with the given pieces and dice already on the table. */
const resumeAt = (over: Partial<Ludo>, moveSeconds = 30) => {
  const g = { ...newGame(4, 1, 'naija'), ...over };
  window.localStorage.setItem(KEY, JSON.stringify({ g, cfg: defaultConfig(), level: 'balanced', moveSeconds, savedAt: 1 }));
  render(<LudoGame />);
  fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
};
const pieces = () => loadLudo()!.g.pieces[0]!;
const withPieces = (green: number[]): number[][] => [green, [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]];

describe('Ludo plays the only move for you', () => {
  it('brings the first piece out by itself on a six, with no tap', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // a six
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Flex' })); // one die, so there is nothing to choose
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    fireEvent.click(rollBtn());
    expect(pieces()).toEqual([-1, -1, -1, -1]);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(pieces()).toEqual([0, -1, -1, -1]);
  });

  it('plays nothing while both dice could still go on one piece', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.999); // two sixes
    start();
    fireEvent.click(rollBtn());
    act(() => { vi.advanceTimersByTime(2000); });
    expect(pieces()).toEqual([-1, -1, -1, -1]);
    expect(screen.getByRole('button', { name: /Both dice together/ })).toBeTruthy();
  });

  it('leaves a real choice to the player', () => {
    vi.useFakeTimers();
    resumeAt({ pieces: withPieces([5, 10, -1, -1]), dice: [3, 2], left: [3, 2] });
    act(() => { vi.advanceTimersByTime(2000); });
    expect(pieces()).toEqual([5, 10, -1, -1]);
    expect(status()).toBe('Tap a die, then a glowing piece');
  });
});

describe('Ludo move clock', () => {
  const clock = () => screen.queryByRole('timer');

  it('is set up before the game (30 seconds unless changed) and runs while a person is to move', () => {
    render(<LudoGame />);
    expect(screen.getByRole('button', { name: '30s' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '45s' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(clock()!.textContent).toBe('You: 0:45 left');
    expect(loadLudo()!.moveSeconds).toBe(45);
  });

  it('counts down, and rolls for the player when the time is up', () => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0); // a 1 and a 1: nothing to move
    start();
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(clock()!.textContent).toBe('You: 0:20 left');
    act(() => { vi.advanceTimersByTime(20_500); });
    expect(status()).toBe('Time’s up, so a move was played for You');
    expect(loadLudo()!.g.event.kind).toBe('noMove'); // the roll was made for them
  });

  it('plays a move for the player when the time runs out with the dice on the table, then restarts', () => {
    vi.useFakeTimers();
    resumeAt({ pieces: withPieces([5, 10, -1, -1]), dice: [3, 2], left: [3, 2] });
    expect(clock()!.textContent).toBe('You: 0:30 left');
    act(() => { vi.advanceTimersByTime(30_500); });
    expect(loadLudo()!.g.left).toHaveLength(1); // one die was used for them
    expect(pieces()).not.toEqual([5, 10, -1, -1]);
    expect(clock()!.textContent).toBe('You: 0:30 left'); // a fresh clock for the other die
  });

  it('does not run for bots, and is off when set to Off', () => {
    vi.useFakeTimers();
    resumeAt({ turn: 1 }); // Bisi, a bot, to move
    expect(clock()).toBeNull();
    cleanup();
    window.localStorage.clear();
    resumeAt({}, 0);
    act(() => { vi.advanceTimersByTime(120_000); });
    expect(clock()).toBeNull();
    expect(loadLudo()!.g.dice).toBeNull(); // nobody rolled for the player
  });
});
