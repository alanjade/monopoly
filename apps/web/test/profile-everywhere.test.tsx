// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicLobby } from '@lagos/engine';

const push = vi.fn();
const back = vi.fn();
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back, replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

import DraughtsGame from '@/components/DraughtsGame';
import GamePicker from '@/components/GamePicker';
import LudoGame from '@/components/LudoGame';
import { JoinScreen, LobbyScreen } from '@/components/screens/Online';
import { ProfileScreen } from '@/components/screens/Profile';
import { SettingsPage } from '@/components/screens/Prefs';
import { GAME_KINDS, codeFromScan, gameFromParam, joinLink } from '@/lib/online';
import { loadProfile, saveColor, saveName } from '@/lib/profile';
import { newGame as newDraughts } from '@/lib/draughts';
import { newGame as newLudo } from '@/lib/ludo';
import { defaultConfig } from '@/lib/ludo-session';

beforeEach(() => { push.mockClear(); back.mockClear(); window.localStorage.clear(); window.sessionStorage.clear(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('room links name the game', () => {
  it('carries the game in the invite link, and the code still scans', () => {
    for (const g of GAME_KINDS) {
      const link = joinLink('KQ7M2X', g);
      expect(link).toBe(`${window.location.origin}/join?code=KQ7M2X&game=${g}`);
      expect(codeFromScan(link)).toBe('KQ7M2X');
      expect(gameFromParam(new URL(link).searchParams.get('game'))).toBe(g);
    }
    expect(joinLink('KQ7M2X')).toContain('game=monopoly');
  });

  it('ignores a game that is not one of ours', () => {
    expect(gameFromParam('chess')).toBeNull();
    expect(gameFromParam(null)).toBeNull();
    expect(gameFromParam('')).toBeNull();
  });

  const lobby = (game: PublicLobby['game']): PublicLobby => ({
    code: 'KQ7M2X', max: 4, started: false, game,
    members: [{ id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true }],
  });
  const props = { reconnecting: false, problem: null, onReady: vi.fn(), onStart: vi.fn(), onLeave: vi.fn() };

  it.each([['monopoly', 'Lagos Tycoon'], ['ludo', 'Ludo'], ['draughts', 'Draughts'], ['whot', 'Whot!']] as const)('shares a %s room as %s, with that game in the link', async (game, name) => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share });
    render(<LobbyScreen lobby={lobby(game)} me={1} {...props} />);
    await act(async () => { fireEvent.click(screen.getByText('Share invite link')); });
    expect(share).toHaveBeenCalledWith({ title: name, text: `Join my ${name} game with code KQ7M2X`, url: `${window.location.origin}/join?code=KQ7M2X&game=${game}` });
  });

  it('a room from an older server with no game is a Lagos Tycoon room', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share });
    render(<LobbyScreen lobby={lobby(undefined)} me={1} {...props} />);
    await act(async () => { fireEvent.click(screen.getByText('Share invite link')); });
    expect(share.mock.calls[0]![0]).toMatchObject({ title: 'Lagos Tycoon', url: expect.stringContaining('game=monopoly') });
  });

  it('copies the same game-specific link when sharing is not available', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { ...navigator, share: undefined, clipboard: { writeText } });
    render(<LobbyScreen lobby={lobby('ludo')} me={1} {...props} />);
    await act(async () => { fireEvent.click(screen.getByText('Share invite link')); });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/join?code=KQ7M2X&game=ludo`);
  });

  it('the join screen says which game the link is for, and stays generic without one', () => {
    render(<JoinScreen initialCode="KQ7M2X" game="ludo" />);
    expect(screen.getByRole('heading', { name: 'Join a Ludo game' })).toBeTruthy();
    cleanup();
    render(<JoinScreen initialCode="KQ7M2X" />);
    expect(screen.getByRole('heading', { name: 'Join a game' })).toBeTruthy();
  });
});

describe('the profile belongs to every game', () => {
  it('is on the game list, with the name, colour and record', () => {
    saveName('Ife'); saveColor('#D4468B');
    window.localStorage.setItem('lagos-tycoon:profile:v1', JSON.stringify({ color: '#D4468B', since: 1, games: 7, wins: 3, recorded: [] }));
    render(<GamePicker />);
    const chip = screen.getByRole('link', { name: 'Profile' });
    expect(chip.getAttribute('href')).toBe('/profile');
    expect(chip.textContent).toContain('Ife');
    expect(chip.textContent).toContain('Games: 7');
    expect(chip.textContent).toContain('Wins: 3');
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/settings');
  });

  it('shows a plain "Player" chip before any profile exists', () => {
    render(<GamePicker />);
    expect(screen.getByRole('link', { name: 'Profile' }).textContent).toContain('Player');
  });

  it('is a row in Settings', () => {
    render(<SettingsPage />);
    expect(screen.getByRole('link', { name: /Profile/ }).getAttribute('href')).toBe('/profile');
  });

  it('Back goes to wherever it was opened from, or to the game list when opened directly', () => {
    vi.stubGlobal('history', { length: 3 });
    render(<ProfileScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
    cleanup();
    vi.stubGlobal('history', { length: 1 });
    render(<ProfileScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(push).toHaveBeenCalledWith('/');
  });

  it('calls the colour a colour, not a Monopoly token', () => {
    render(<ProfileScreen />);
    expect(screen.getByText('Colour')).toBeTruthy();
    expect(screen.queryByText('Token')).toBeNull();
  });
});

describe('Ludo and Draughts count on the profile', () => {
  it('a Ludo win by the person counts once', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const g = { ...newLudo(4, 1, 'naija'), pieces: [[56, 56, 56, 53], [-1, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]], dice: [3, 1], left: [3, 1] };
    window.localStorage.setItem('lagos-tycoon:ludo', JSON.stringify({ g, cfg: defaultConfig(), level: 'balanced', moveSeconds: 0, savedAt: 1 }));
    render(<LudoGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    expect(loadProfile()).toMatchObject({ games: 0, wins: 0 });
    fireEvent.click(screen.getAllByRole('button', { name: /piece/ }).filter((b) => !(b as HTMLButtonElement).disabled)[0]!);
    expect(loadProfile()).toMatchObject({ games: 1, wins: 1 });
    act(() => {}); // a re-render changes nothing
    expect(loadProfile().games).toBe(1);
  });

  it('a Draughts resignation against the bot counts as a loss', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    window.localStorage.setItem('lagos-tycoon:draughts', JSON.stringify({ g: newDraughts(), setup: { vs: 'bot', you: 0, names: ['You', 'Bisi'], level: 'medium', flying: true, backward: false, majority: false }, undo: [], savedAt: 1 }));
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    expect(loadProfile()).toMatchObject({ games: 1, wins: 0 });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(loadProfile().games).toBe(1);
  });

  it('a Draughts resignation by the second player on one phone counts as a win for the first', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
    window.localStorage.setItem('lagos-tycoon:draughts', JSON.stringify({ g: { ...newDraughts(), turn: 1 }, setup: { vs: 'two', you: 0, names: ['You', 'Bisi'], level: 'medium', flying: true, backward: false, majority: false }, undo: [], savedAt: 1 }));
    render(<DraughtsGame />);
    fireEvent.click(screen.getByRole('button', { name: 'Continue game' }));
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    expect(loadProfile()).toMatchObject({ games: 1, wins: 1 });
  });
});
