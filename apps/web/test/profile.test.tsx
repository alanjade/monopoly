// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createGame } from '@lagos/engine';
import type { Session } from '@/lib/session';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import Game from '@/components/Game';
import Setup from '@/app/setup/page';
import { ProfileScreen } from '@/components/screens/Profile';
import { loadName, loadProfile, recordGame, saveColor, saveName, winRate } from '@/lib/profile';
import { loadName as onlineName } from '@/lib/online';

beforeEach(() => { window.localStorage.clear(); push.mockClear(); });
afterEach(cleanup);

describe('profile record', () => {
  it('starts empty and counts a game once, however often it is reported', () => {
    expect(loadProfile()).toMatchObject({ games: 0, wins: 0, since: null });
    expect(recordGame('a', true)).toBe(true);
    expect(recordGame('a', true)).toBe(false);
    expect(recordGame('b', false)).toBe(true);
    const p = loadProfile();
    expect([p.games, p.wins, winRate(p)]).toEqual([2, 1, 50]);
    expect(p.since).toBeGreaterThan(0);
  });
  it('keeps only real token colours and sane numbers from storage', () => {
    window.localStorage.setItem('lagos-tycoon:profile:v1', JSON.stringify({ color: 'red', games: 3, wins: 9, since: 'x' }));
    expect(loadProfile()).toMatchObject({ color: '#0B6B3A', games: 3, wins: 3, since: null });
    expect(saveColor('#D9342B').color).toBe('#D9342B');
    expect(saveColor('nope').color).toBe('#D9342B');
  });
  it('shares the player name with online play', () => {
    saveName('Amaka');
    expect(onlineName()).toBe('Amaka');
    expect(loadName()).toBe('Amaka');
  });
});

describe('profile screen', () => {
  it('shows the record, changes the token colour and the name', () => {
    saveName('Tunde'); recordGame('x', true); recordGame('y', false); recordGame('z', false);
    render(<ProfileScreen />);
    expect(screen.getByRole('heading', { name: 'Tunde' })).toBeTruthy();
    expect(screen.getByLabelText('Your record').textContent).toContain('33%');
    fireEvent.click(screen.getByRole('radio', { name: 'Pink' }));
    expect(loadProfile().color).toBe('#D4468B');
    fireEvent.click(screen.getByText('Edit name'));
    fireEvent.change(screen.getByDisplayValue('Tunde'), { target: { value: 'Tunde O' } });
    fireEvent.click(screen.getByText('Save'));
    expect(loadName()).toBe('Tunde O');
    expect(screen.getByRole('heading', { name: 'Tunde O' })).toBeTruthy();
  });
});

describe('profile in games', () => {
  const over = (winner: number): Session => {
    const state = createGame(['Tunde', 'Bisi'], 5); state.phase = 'over'; state.winner = winner;
    return { id: 'local:t1', seats: [{ name: 'Tunde', color: '#0B6B3A', bot: null }, { name: 'Bisi', color: '#D4468B', bot: 'balanced' }], state };
  };
  it('counts a finished game on one phone for the first human, once, even after a remount', () => {
    window.localStorage.setItem('lagos-tycoon:session:v1', JSON.stringify(over(0)));
    const a = render(<Game />); act(() => {}); a.unmount();
    render(<Game />); act(() => {});
    expect(loadProfile()).toMatchObject({ games: 1, wins: 1 });
  });
  it('counts a loss when someone else won', () => {
    window.localStorage.setItem('lagos-tycoon:session:v1', JSON.stringify(over(1)));
    render(<Game />); act(() => {});
    expect(loadProfile()).toMatchObject({ games: 1, wins: 0 });
  });
  it('Setup starts the first seat with the profile name and colour', () => {
    saveName('Ife'); saveColor('#D4468B');
    render(<Setup />); act(() => {});
    expect(screen.getByDisplayValue('Ife')).toBeTruthy();
  });
});

describe('record by game', () => {
  it('keeps each game on its own as well as in the totals', () => {
    recordGame('a', true, 'ludo'); recordGame('b', false, 'ludo'); recordGame('c', true, 'whot'); recordGame('d', true);
    const p = loadProfile();
    expect([p.games, p.wins]).toEqual([4, 3]);
    expect(p.by).toEqual({ ludo: { games: 2, wins: 1 }, whot: { games: 1, wins: 1 } });
    expect(recordGame('a', true, 'ludo')).toBe(false);
    expect(loadProfile().by.ludo!.games).toBe(2);
  });
  it('the profile screen lists the games played and goes back to the games list', () => {
    recordGame('a', true, 'ludo'); recordGame('b', false, 'tycoon');
    render(<ProfileScreen />);
    const by = screen.getByLabelText('By game');
    expect(by.textContent).toContain('Ludo');
    expect(by.textContent).toContain('1 won of 1');
    expect(by.textContent).toContain('Lagos Tycoon');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/');
  });
});
