// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { whot } from '@lagos/engine';
import type { PublicLobby, RoomSeat } from '@lagos/engine';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }), useSearchParams: () => new URLSearchParams() }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import WhotOnline from '@/components/WhotOnline';
import { LobbyScreen, OnlineScreen, PublicRooms } from '@/components/screens/Online';
import { useRoom } from '@/lib/online';
import type { RoomApi, RoomWhot } from '@/lib/online';

beforeEach(() => {
  vi.useFakeTimers();
  push.mockClear();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); window.localStorage.clear(); window.location.hash = ''; });

const seat = (id: number, name: string, over: Partial<RoomSeat> = {}): RoomSeat => ({ id, name, color: '#000', connected: true, bot: false, holdLeft: null, ...over });
const seats = [seat(1, 'Tunde'), seat(2, 'Amaka'), seat(3, 'Bisi')];
const noop = () => {};
const props = { problem: null, onPlay: noop, onDraw: noop, onRematch: noop, onTakeBack: noop, onBot: noop, onResign: noop, onLeave: noop };
const c = (id: number, shape: whot.Card['shape'], n: number): whot.Card => ({ id, shape, n });

/** A game with set hands and top card, seen by `seat`. */
function room(seatNo: number, hands: whot.Card[][], top: whot.Card, over: Partial<whot.Whot> = {}, extra: Partial<RoomWhot> = {}): RoomWhot {
  const g = { ...whot.newGame(hands.length, 3), hands, pile: [top], market: [c(90, 'star', 3), c(91, 'star', 4)], turn: 0, want: null, pick: 0, pickN: null, ...over };
  return { v: whot.viewFor(g, seatNo), seats: seats.slice(0, hands.length), hostId: 1, rematch: [], ...extra };
}
const hands = [[c(1, 'circle', 4), c(2, 'cross', 9), c(3, 'whot', 20)], [c(4, 'star', 7)], [c(5, 'star', 2), c(6, 'star', 5)]];
const top = c(50, 'circle', 10);
const cardBtn = (name: string) => screen.getByRole('button', { name });

describe('an online Whot! game', () => {
  it('shows only your cards, the count of the others, and lets you play on your turn only', () => {
    const onPlay = vi.fn();
    render(<WhotOnline {...props} room={room(0, hands, top)} me={1} onPlay={onPlay} />);
    expect(document.querySelector('.lg-status')!.textContent).toBe('Your turn: play a card or pick from the market');
    expect(screen.getByText('Amaka').closest('.wplayer')!.textContent).toContain('Last card!');
    expect(screen.getByText('Bisi').closest('.wplayer')!.textContent).toContain('2 cards');
    expect(document.querySelectorAll('.whand .wcard')).toHaveLength(3);
    expect((cardBtn('9 cross') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cardBtn('4 circle'));
    expect(onPlay).toHaveBeenCalledWith(1);
    cleanup();

    // Amaka (seat 1) waits for Tunde, and sees her own card only.
    const waiting = vi.fn();
    render(<WhotOnline {...props} room={room(1, hands, top)} me={2} onPlay={waiting} />);
    expect(document.querySelector('.lg-status')!.textContent).toBe('Tunde is thinking…');
    expect(document.querySelectorAll('.whand .wcard')).toHaveLength(1);
    expect((cardBtn('7 star') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cardBtn('7 star'));
    expect(waiting).not.toHaveBeenCalled();
  });

  it('asks which shape you want when you play Whot, and sends it', () => {
    const onPlay = vi.fn();
    render(<WhotOnline {...props} room={room(0, hands, top)} me={1} onPlay={onPlay} />);
    fireEvent.click(cardBtn('Whot'));
    expect(screen.getByRole('dialog', { name: 'Which shape do you want?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /square/ }));
    expect(onPlay).toHaveBeenCalledWith(3, 'square');
  });

  it('picks from the market, and tells you what you owe', () => {
    const onDraw = vi.fn();
    const owed = room(2, hands, c(51, 'star', 2), { turn: 2, pick: 2, pickN: 2 });
    render(<WhotOnline {...props} room={owed} me={3} onDraw={onDraw} />);
    expect(document.querySelector('.lg-status')!.textContent).toBe('Play a 2 to pass it on, or pick 2 cards');
    expect((cardBtn('2 star') as HTMLButtonElement).disabled).toBe(false);
    expect((cardBtn('5 star') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Pick from the market/ }));
    expect(onDraw).toHaveBeenCalledTimes(1);
  });

  it('shows a bot in your seat and lets you take it back, and holds an away player’s seat', () => {
    const onTakeBack = vi.fn(); const onBot = vi.fn();
    const botted = room(0, hands, top, { turn: 1 }, { seats: [seat(1, 'Tunde', { bot: 'balanced' as never }), seat(2, 'Amaka'), seat(3, 'Bisi')] });
    render(<WhotOnline {...props} room={botted} me={1} onTakeBack={onTakeBack} />);
    fireEvent.click(screen.getByRole('button', { name: 'Take my seat back' }));
    expect(onTakeBack).toHaveBeenCalledTimes(1);
    cleanup();
    const away = room(0, hands, top, { turn: 0 }, { seats: [seat(1, 'Tunde'), seat(2, 'Amaka', { connected: false, holdLeft: 120_000 }), seat(3, 'Bisi')] });
    render(<WhotOnline {...props} room={away} me={1} onBot={onBot} />);
    expect(screen.getByText('Amaka disconnected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Let a bot play' }));
    expect(onBot).toHaveBeenCalledWith(2);
  });

  it('asks before you resign, and a player who left is no longer at the table', () => {
    const onResign = vi.fn();
    const left = room(0, [hands[0]!, [], hands[2]!], top, { out: [false, true, false] });
    render(<WhotOnline {...props} room={left} me={1} onResign={onResign} />);
    expect(document.querySelector('.wopps')!.textContent).not.toContain('Amaka');
    fireEvent.click(screen.getByRole('button', { name: 'Resign' }));
    expect(onResign).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, resign' }));
    expect(onResign).toHaveBeenCalledTimes(1);
  });

  it('shows who won, and a rematch that waits for the others', () => {
    const onRematch = vi.fn();
    const done = room(0, hands, top, { winner: 1 });
    const { unmount } = render(<WhotOnline {...props} room={done} me={1} onRematch={onRematch} />);
    act(() => { vi.advanceTimersByTime(800); });
    expect(screen.getByRole('dialog', { name: 'Amaka wins!' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(onRematch).toHaveBeenCalledTimes(1);
    unmount();
    render(<WhotOnline {...props} room={{ ...done, rematch: [1] }} me={1} />);
    act(() => { vi.advanceTimersByTime(800); });
    expect((screen.getByRole('button', { name: /Waiting for/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('says loudly who wants a rematch', () => {
    const done = room(0, hands, top, { winner: 1 });
    const name = (id: number) => done.seats.find((s) => s.id === id)!.name;
    const { unmount } = render(<WhotOnline {...props} room={{ ...done, rematch: [2] }} me={1} />);
    act(() => { vi.advanceTimersByTime(800); });
    expect(document.querySelector('.rematch-note')!.textContent).toBe(`${name(2)} wants a rematch`);
    unmount();
    const ids = done.seats.map((s) => s.id).filter((id) => id !== 1).slice(0, 2);
    if (ids.length === 2) {
      render(<WhotOnline {...props} room={{ ...done, rematch: ids }} me={1} />);
      act(() => { vi.advanceTimersByTime(800); });
      expect(document.querySelector('.rematch-note')!.textContent).toBe(`${ids.map(name).join(', ')} want a rematch`);
    }
  });
});

describe('Whot! in the online lobby', () => {
  it('can be picked when making a room, and opens from the #whot link', () => {
    render(<OnlineScreen />);
    fireEvent.click(screen.getByRole('button', { name: 'Whot!' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create a room' }));
    expect(push).toHaveBeenCalledWith(expect.stringMatching(/^\/room\?code=[A-Z0-9]{6}&new=1&game=whot$/));
    cleanup();
    window.location.hash = '#whot';
    render(<OnlineScreen />);
    expect(screen.getByRole('button', { name: 'Whot!' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('shows the host a lobby with no Lagos Tycoon options, and starts with no options', () => {
    const lobby: PublicLobby = {
      code: 'KQ7M2X', game: 'whot', max: 4, started: false,
      members: [{ id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true }, { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false }],
    };
    const onStart = vi.fn();
    render(<LobbyScreen lobby={lobby} me={1} reconnecting={false} problem={null} onReady={noop} onStart={onStart} onLeave={noop} />);
    expect(screen.getByText('Whot!')).toBeTruthy();
    expect(screen.queryByText('Starting cash')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start game' }));
    expect(onStart).toHaveBeenCalledWith();
  });

  it('labels Whot! rooms in the list of open rooms', async () => {
    const rooms = [{ code: 'KQ7M2X', host: 'Tunde', players: 1, max: 4, game: 'whot' as const }];
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ rooms }) }));
    await act(async () => { render(<PublicRooms onJoin={noop} />); });
    expect(screen.getByText(/Whot! · Tunde’s room/)).toBeTruthy();
  });
});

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

describe('the Whot! room connection', () => {
  function Probe({ onApi }: { onApi: (a: RoomApi) => void }) {
    onApi(useRoom('KQ7M2X', 'Tunde', { create: true, game: 'whot' }));
    return null;
  }
  it('asks for a Whot! room, takes your view from the room, and sends cards, picks and rematches', async () => {
    FakeSocket.all = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    let api!: RoomApi;
    render(<Probe onApi={(a) => { api = a; }} />);
    await act(async () => { vi.advanceTimersByTime(5); });
    const ws = FakeSocket.all[0]!;
    expect(ws.sent[0]).toMatchObject({ t: 'hello', name: 'Tunde', create: true, game: 'whot' });
    expect(api.whot).toBeNull();
    const r = room(0, hands, top);
    await act(async () => { ws.say({ t: 'welcome', id: 1, token: 'tok' }); ws.say({ t: 'wstate', v: r.v, seats: r.seats, hostId: 1 }); });
    expect(api.whot?.v.hand.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(api.whot?.rematch).toEqual([]);
    expect(api.game).toBeNull(); expect(api.draughts).toBeNull();
    act(() => api.whotPlay(1));
    expect(ws.sent.at(-1)).toEqual({ t: 'wplay', card: 1 });
    act(() => api.whotPlay(3, 'star'));
    expect(ws.sent.at(-1)).toEqual({ t: 'wplay', card: 3, want: 'star' });
    act(() => api.whotDraw());
    expect(ws.sent.at(-1)).toEqual({ t: 'wdraw' });
    act(() => api.whotRematch());
    expect(ws.sent.at(-1)).toEqual({ t: 'rematch' });
  });
});

describe('Back from the online screens', () => {
  it('goes to the game that was picked, not to Lagos Tycoon', () => {
    window.location.hash = '#whot';
    const { unmount } = render(<OnlineScreen />);
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/whot');
    unmount();
    window.location.hash = '#ludo';
    render(<OnlineScreen />);
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/ludo');
    window.location.hash = '';
  });
});
