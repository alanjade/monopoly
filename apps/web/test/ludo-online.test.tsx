// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ludo } from '@lagos/engine';
import type { PublicLobby, RoomSeat } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import LudoOnline from '@/components/LudoOnline';
import { LobbyScreen, OnlineScreen } from '@/components/screens/Online';

beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: true })); vi.useFakeTimers(); });
afterEach(() => { vi.unstubAllGlobals(); cleanup(); vi.useRealTimers(); window.localStorage.clear(); window.location.hash = ''; });

const seats: RoomSeat[] = [
  { id: 1, name: 'Tunde', color: '#000', connected: true, bot: false, holdLeft: null },
  { id: 2, name: 'Amaka', color: '#000', connected: true, bot: false, holdLeft: null },
];
const noop = () => {};
const status = () => document.querySelector('.lg-status')!.textContent;
const props = { problem: null, onRoll: noop, onMove: noop, onSum: noop, onLeave: noop, onRematch: noop };
/** A one-die game where green has pieces at 5 and 10 and the die shows 3, so there is a real choice. */
const choice = () => {
  const g = ludo.newGame(2, 5, 'flex');
  g.pieces[0] = [5, 10, -1, -1];
  return ludo.roll(g, 3, 3);
};

describe('online Ludo', () => {
  it('on your turn you can roll; the other player sees whose turn it is', () => {
    const g = ludo.newGame(2, 5);
    const onRoll = vi.fn();
    render(<LudoOnline {...props} room={{ g, seats, hostId: 1, rematch: [] }} me={1} onRoll={onRoll} />);
    const roll = screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement;
    expect(roll.disabled).toBe(false);
    fireEvent.click(roll);
    expect(onRoll).toHaveBeenCalledTimes(1);
    cleanup();
    render(<LudoOnline {...props} room={{ g, seats, hostId: 1, rematch: [] }} me={2} />);
    expect((screen.getByRole('button', { name: 'Roll' }) as HTMLButtonElement).disabled).toBe(true);
    expect(status()).toBe('Tunde is thinking…');
  });

  it('with a real choice, tapping a glowing piece sends the die and the piece', () => {
    const onMove = vi.fn();
    render(<LudoOnline {...props} room={{ g: choice(), seats, hostId: 1, rematch: [] }} me={1} onMove={onMove} />);
    expect(status()).toBe('Tap a die, then a glowing piece');
    const pieces = screen.getAllByRole('button', { name: /piece/ });
    expect(pieces).toHaveLength(2);
    fireEvent.click(pieces[1]!);
    expect(onMove).toHaveBeenCalledWith({ seat: 0, piece: 1, die: 3 });
  });

  it('you cannot move on the other player’s turn', () => {
    const onMove = vi.fn();
    render(<LudoOnline {...props} room={{ g: choice(), seats, hostId: 1, rematch: [] }} me={2} onMove={onMove} />);
    expect(screen.queryAllByRole('button', { name: /piece/ })).toHaveLength(0);
    expect(onMove).not.toHaveBeenCalled();
  });

  it('plays the only possible move for you after a short pause', () => {
    const g = ludo.newGame(2, 5, 'flex');
    g.pieces[0] = [10, 56, 56, 56];
    const onMove = vi.fn();
    render(<LudoOnline {...props} room={{ g: ludo.roll(g, 4, 4), seats, hostId: 1, rematch: [] }} me={1} onMove={onMove} />);
    act(() => { vi.advanceTimersByTime(700); });
    expect(onMove).toHaveBeenCalledWith({ seat: 0, piece: 0, die: 4 });
  });

  it('Naija: the second player in the room holds the second pair of colours, and a winner gets the result screen', () => {
    const g = { ...ludo.newGame(2, 5), winner: 1, turn: 1 };
    render(<LudoOnline {...props} room={{ g, seats, hostId: 1, rematch: [] }} me={2} />);
    expect(screen.getByRole('dialog').textContent).toContain('Amaka wins!');
  });

  it('shows a player who is away dimmed', () => {
    const away = seats.map((s, i) => (i === 1 ? { ...s, connected: false } : s));
    render(<LudoOnline {...props} room={{ g: ludo.newGame(2, 5), seats: away, hostId: 1, rematch: [] }} me={1} />);
    expect(document.querySelectorAll('.lg-away')).toHaveLength(1);
  });
});

describe('Ludo in the lobby and the online screen', () => {
  const lobby: PublicLobby = { code: 'KQ7M2X', game: 'ludo', max: 4, started: false, members: [
    { id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true },
    { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false },
  ] };
  it('a Ludo lobby shows the Ludo modes instead of Monopoly options, and starts in the chosen mode', () => {
    const onStart = vi.fn();
    render(<LobbyScreen lobby={lobby} me={1} reconnecting={false} problem={null} onReady={noop} onStart={onStart} onLeave={noop} />);
    expect(screen.queryByText('Starting cash')).toBeNull();
    expect(document.body.textContent).toContain('2 of 4');
    fireEvent.click(screen.getByRole('button', { name: 'Fasttrack' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(onStart.mock.calls[0]![1]).toBe('fasttrack');
  });

  it('a Monopoly lobby still sends no Ludo mode', () => {
    const onStart = vi.fn();
    render(<LobbyScreen lobby={{ ...lobby, game: 'monopoly', max: 6 }} me={1} reconnecting={false} problem={null} onReady={noop} onStart={onStart} onLeave={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(onStart.mock.calls[0]).toHaveLength(1);
  });

  it('the online screen lets you choose Ludo, and can open with it chosen', () => {
    render(<OnlineScreen />);
    expect(screen.getByRole('button', { name: 'Lagos Tycoon' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Ludo' }));
    expect(screen.getByRole('button', { name: 'Ludo' }).getAttribute('aria-pressed')).toBe('true');
    cleanup();
    window.location.hash = '#ludo';
    render(<OnlineScreen />);
    expect(screen.getByRole('button', { name: 'Ludo' }).getAttribute('aria-pressed')).toBe('true');
  });
});
