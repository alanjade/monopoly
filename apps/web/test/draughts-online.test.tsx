// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { draughts } from '@lagos/engine';
import type { PublicLobby, RoomSeat } from '@lagos/engine';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import DraughtsOnline from '@/components/DraughtsOnline';
import { LobbyScreen, OnlineScreen, PublicRooms } from '@/components/screens/Online';
import { useRoom } from '@/lib/online';
import type { RoomApi } from '@/lib/online';

const sq = (name: string): number => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);

beforeEach(() => {
  vi.useFakeTimers();
  push.mockClear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.localStorage.clear(); window.location.hash = ''; });

const seat = (id: number, name: string, over: Partial<RoomSeat> = {}): RoomSeat => ({ id, name, color: '#000', connected: true, bot: false, holdLeft: null, ...over });
const seats = [seat(1, 'Tunde'), seat(2, 'Amaka')];
const noop = () => {};
const props = { problem: null, onMove: noop, onTakeBack: noop, onBot: noop, onResign: noop, onLeave: noop };
const piece = (name: string) => screen.getByRole('button', { name });

/** A position from lists of squares ('c3' a man, 'c3k' a king). */
function position(side0: string[], side1: string[], turn: 0 | 1 = 0): draughts.Draughts {
  const g = draughts.newGame();
  const board: (draughts.Piece | null)[] = g.board.map(() => null);
  let id = 0;
  for (const [side, list] of [[0, side0], [1, side1]] as const) for (const s of list) board[sq(s)] = { id: id++, side, king: s.endsWith('k') };
  return { ...g, board, turn };
}

describe('an online Draughts game', () => {
  it('shows your colour at the bottom, whichever it is, and lets you move on your turn only', () => {
    const onMove = vi.fn();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={1} onMove={onMove} />);
    expect(screen.getByRole('status').textContent).toBe('Your turn');
    fireEvent.click(piece('Green man on c3'));
    expect(screen.getAllByRole('button', { name: /^Move to/ }).map((b) => b.getAttribute('aria-label')).sort()).toEqual(['Move to b4', 'Move to d4']);
    fireEvent.click(piece('Move to d4'));
    expect(onMove).toHaveBeenCalledWith({ from: sq('c3'), to: sq('d4') });
    expect(onMove).toHaveBeenCalledTimes(1);
    cleanup();

    // Amaka plays Gold: she waits for Green, and her pieces are the ones that will be tappable on her turn.
    const waiting = vi.fn();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={2} onMove={waiting} />);
    expect(screen.getByRole('status').textContent).toBe('Tunde is thinking…');
    expect(screen.queryAllByRole('button', { name: /man on/ })).toHaveLength(0);
    expect(waiting).not.toHaveBeenCalled();
    cleanup();
    const g = draughts.play(draughts.newGame(), { from: sq('c3'), to: sq('d4') });
    render(<DraughtsOnline {...props} room={{ g, seats, hostId: 1, rematch: [] }} me={2} />);
    expect(screen.getByRole('status').textContent).toBe('Your turn');
    expect(screen.getAllByRole('button', { name: /^Gold man on/ }).length).toBeGreaterThan(0);
  });

  it('says a capture is compulsory, and sends each jump of a chain as its own step', () => {
    const onMove = vi.fn();
    const first = position(['c3'], ['d4', 'f6', 'a7']);
    const { rerender } = render(<DraughtsOnline {...props} room={{ g: first, seats, hostId: 1, rematch: [] }} me={1} onMove={onMove} />);
    expect(screen.getByRole('status').textContent).toBe('You must capture');
    fireEvent.click(piece('Jump to e5'));
    expect(onMove).toHaveBeenLastCalledWith({ from: sq('c3'), to: sq('e5') });
    // The room answers with the same player still to jump.
    rerender(<DraughtsOnline {...props} room={{ g: draughts.play(first, { from: sq('c3'), to: sq('e5') }), seats, hostId: 1, rematch: [] }} me={1} onMove={onMove} />);
    expect(screen.getByRole('status').textContent).toBe('Keep jumping');
    fireEvent.click(piece('Jump to g7'));
    expect(onMove).toHaveBeenLastCalledWith({ from: sq('e5'), to: sq('g7') });
  });

  it('turns a problem from the room into the status line', () => {
    render(<DraughtsOnline {...props} problem="That move is not allowed." room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={2} />);
    expect(screen.getByRole('status').textContent).toBe('That move is not allowed.');
  });

  it('counts down the move clock for whoever is on the move', () => {
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={2} />);
    expect(screen.getByText('Tunde: 1:00 left')).toBeTruthy();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.getByText('Tunde: 0:55 left')).toBeTruthy();
  });

  it('shows who is away, lets only the host hand their seat to a bot, and shows the hold time', () => {
    const away = [seat(1, 'Tunde'), seat(2, 'Amaka', { connected: false, holdLeft: 240_000 })];
    const onBot = vi.fn();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats: away, hostId: 1, rematch: [] }} me={1} onBot={onBot} />);
    expect(screen.getByText('Amaka disconnected')).toBeTruthy();
    expect(screen.getByText(/held for 4:00/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Let a bot play' }));
    expect(onBot).toHaveBeenCalledWith(2);
    cleanup();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats: away, hostId: 2, rematch: [] }} me={1} />);
    expect(screen.getByText('Amaka disconnected')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Let a bot play' })).toBeNull();   // not the host
  });

  it('offers your seat back when a bot is playing for you, and does not let you move meanwhile', () => {
    const botMe = [seat(1, 'Tunde', { bot: true }), seat(2, 'Amaka')];
    const onTakeBack = vi.fn(); const onMove = vi.fn();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats: botMe, hostId: 1, rematch: [] }} me={1} onTakeBack={onTakeBack} onMove={onMove} />);
    expect(screen.queryAllByRole('button', { name: /man on/ })).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Take my seat back' }));
    expect(onTakeBack).toHaveBeenCalled();
    cleanup();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={1} />);
    expect(screen.queryByRole('button', { name: 'Take my seat back' })).toBeNull();
  });

  it('asks before resigning, and leaving from the header leaves', () => {
    const onResign = vi.fn(); const onLeave = vi.fn();
    render(<DraughtsOnline {...props} room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={1} onResign={onResign} onLeave={onLeave} />);
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Resign this game?' })).getByRole('button', { name: 'Cancel' }));
    expect(onResign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    expect(onResign).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Leave game' }));
    expect(onLeave).toHaveBeenCalledTimes(1);
  });

  it('shows the result to both players, with the reason, and Back leaves', () => {
    const g = draughts.resign(draughts.newGame(), 1);
    const onLeave = vi.fn();
    render(<DraughtsOnline {...props} room={{ g, seats, hostId: 1, rematch: [] }} me={2} onLeave={onLeave} />);
    expect(screen.queryByRole('button', { name: 'Resign' })).toBeNull();
    act(() => { vi.advanceTimersByTime(800); });
    const over = screen.getByRole('dialog', { name: 'Tunde wins!' });
    expect(within(over).getByText('Resigned')).toBeTruthy();
    fireEvent.click(within(over).getByRole('button', { name: 'Back' }));
    expect(onLeave).toHaveBeenCalled();
  });

  it('asks for a rematch, waits for the other player, and shows when they asked first', () => {
    const g = draughts.resign(draughts.newGame(), 1);
    const onRematch = vi.fn();
    const { rerender } = render(<DraughtsOnline {...props} onRematch={onRematch} room={{ g, seats, hostId: 1, rematch: [] }} me={2} />);
    act(() => { vi.advanceTimersByTime(800); });
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(onRematch).toHaveBeenCalledTimes(1);
    rerender(<DraughtsOnline {...props} onRematch={onRematch} room={{ g, seats, hostId: 1, rematch: [2] }} me={2} />);
    expect((screen.getByRole('button', { name: 'Waiting for Tunde…' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<DraughtsOnline {...props} onRematch={onRematch} room={{ g, seats, hostId: 1, rematch: [1] }} me={2} />);
    expect(screen.getByText('Tunde wants a rematch')).toBeTruthy();
    // A new game closes the result.
    rerender(<DraughtsOnline {...props} onRematch={onRematch} room={{ g: draughts.newGame(), seats, hostId: 1, rematch: [] }} me={2} />);
    expect(screen.queryByRole('dialog', { name: 'Tunde wins!' })).toBeNull();
  });

  it('reports a draw', () => {
    const g = { ...position(['a1k'], ['h8k']), draw: true, end: 'quiet' as const };
    render(<DraughtsOnline {...props} room={{ g, seats, hostId: 1, rematch: [] }} me={1} />);
    act(() => { vi.advanceTimersByTime(800); });
    expect(screen.getByRole('dialog', { name: 'It’s a draw' })).toBeTruthy();
  });
});

describe('making and joining a Draughts room', () => {
  it('can be chosen when making a room, or arrived at from the Draughts screen', () => {
    render(<OnlineScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Draughts' }));
    expect(screen.getByRole('button', { name: 'Draughts' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Create a room' }));
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/room\?code=[A-Z0-9]{6}&new=1&game=draughts$/));
    cleanup();
    window.location.hash = '#draughts';
    render(<OnlineScreen />);
    expect(screen.getByRole('button', { name: 'Draughts' }).getAttribute('aria-pressed')).toBe('true');
  });

  const lobby = (over: Partial<PublicLobby> = {}): PublicLobby => ({
    code: 'KQ7M2X', game: 'draughts', max: 2, started: false,
    members: [{ id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true }, { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false }],
    ...over,
  });

  it('shows the host a lobby with no Lagos Tycoon options, and starts with no options', () => {
    const onStart = vi.fn();
    render(<LobbyScreen lobby={lobby()} me={1} reconnecting={false} problem={null} onReady={noop} onStart={onStart} onLeave={noop} />);
    expect(screen.getByText('Draughts')).toBeTruthy();
    expect(screen.queryByText('Starting cash')).toBeNull();
    expect(screen.queryByText('Mode')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(onStart).toHaveBeenCalledWith();
  });

  it('labels Draughts rooms in the list of open rooms', async () => {
    const rooms = [{ code: 'KQ7M2X', host: 'Tunde', players: 1, max: 2, game: 'draughts' as const }, { code: 'ABCDEF', host: 'Amaka', players: 2, max: 6 }];
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ rooms }) }));
    const onJoin = vi.fn();
    await act(async () => { render(<PublicRooms onJoin={onJoin} />); });
    expect(screen.getByText(/Draughts · Tunde’s room/)).toBeTruthy();
    expect(screen.getByText('Amaka’s room')).toBeTruthy();
  });
});

/** A WebSocket that keeps what is sent, and lets the test say what the room sends. */
class FakeSocket {
  static all: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 1; sent: Record<string, unknown>[] = [];
  onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: (() => void) | null = null;
  constructor(public url: string) { FakeSocket.all.push(this); setTimeout(() => this.onopen?.(), 0); }
  send(d: string) { this.sent.push(JSON.parse(d)); }
  close() { this.onclose?.(); }
  say(m: object) { this.onmessage?.({ data: JSON.stringify(m) }); }
}

describe('the room connection', () => {
  function Probe({ create, onApi }: { create: boolean; onApi: (a: RoomApi) => void }) {
    const room = useRoom('KQ7M2X', 'Tunde', { create, game: 'draughts' });
    onApi(room);
    return null;
  }

  it('asks for a Draughts room when making one, takes the game from the room, and sends steps', async () => {
    FakeSocket.all = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    let api!: RoomApi;
    render(<Probe create onApi={(a) => { api = a; }} />);
    await act(async () => { vi.advanceTimersByTime(5); });
    const ws = FakeSocket.all[0]!;
    expect(ws.sent[0]).toMatchObject({ t: 'hello', name: 'Tunde', create: true, game: 'draughts' });
    expect(api.draughts).toBeNull();
    await act(async () => { ws.say({ t: 'welcome', id: 1, token: 'tok' }); ws.say({ t: 'dstate', g: draughts.newGame(), seats, hostId: 1 }); });
    expect(api.draughts?.g.turn).toBe(0);
    expect(api.draughts?.seats.map((s) => s.name)).toEqual(['Tunde', 'Amaka']);
    expect(api.game).toBeNull(); expect(api.ludo).toBeNull();
    act(() => api.draughtsMove({ from: sq('c3'), to: sq('d4') }));
    expect(ws.sent.at(-1)).toEqual({ t: 'dmove', from: sq('c3'), to: sq('d4') });
    act(() => api.resign());
    expect(ws.sent.at(-1)).toEqual({ t: 'resign' });
    act(() => api.letBot(2));
    expect(ws.sent.at(-1)).toEqual({ t: 'bot', id: 2 });
    act(() => api.takeBack());
    expect(ws.sent.at(-1)).toEqual({ t: 'back' });
  });

  it('does not ask for a game when joining a room that exists (the room already knows)', async () => {
    FakeSocket.all = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    render(<Probe create={false} onApi={() => {}} />);
    await act(async () => { vi.advanceTimersByTime(5); });
    expect(FakeSocket.all[0]!.sent[0]).toMatchObject({ t: 'hello', create: false });
  });
});
