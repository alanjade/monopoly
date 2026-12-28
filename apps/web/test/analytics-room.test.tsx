// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PublicLobby } from '@lagos/engine';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

let fake: Record<string, unknown> = {};
vi.mock('@/lib/online', async (orig) => ({ ...(await orig<typeof import('@/lib/online')>()), useRoom: () => new Proxy(fake, { get: (t, k) => (k in t ? t[k as string] : () => {}) }) }));

import RoomView from '@/components/RoomView';
import { setConsent } from '@/lib/analytics';

const KEY = 'lagos-tycoon:analytics:v1';
const queue = () => (JSON.parse(window.localStorage.getItem(KEY) ?? '{"queue":[]}') as { queue: Array<Record<string, unknown>> }).queue;
const lobby = (over: Partial<PublicLobby> = {}): PublicLobby => ({
  code: 'KQ7M2X', max: 4, started: false, game: 'ludo',
  members: [{ id: 1, name: 'Tunde', color: '#0B6B3A', ready: true, connected: true, host: true }, { id: 2, name: 'Amaka', color: '#D4468B', ready: true, connected: true, host: false }],
  ...over,
});

beforeEach(() => {
  window.localStorage.clear(); window.sessionStorage.clear();
  process.env.NEXT_PUBLIC_ROOMS_URL = 'wss://rooms.example';
  window.localStorage.setItem('lagos-tycoon:player-name', 'Tunde');
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 204 }));
  setConsent('yes');
  fake = { me: null, lobby: null, game: null, ludo: null, draughts: null, ayo: null, tictactoe: null, snakes: null, whot: null, fatal: null, hostNotice: null, limitHit: null, problem: null, reconnecting: false };
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete process.env.NEXT_PUBLIC_ROOMS_URL; });

describe('online rooms and analytics', () => {
  it('notes the game when a room is created, once, and never the room code', () => {
    fake = { ...fake, me: 1, lobby: lobby() };
    const { rerender } = render(<RoomView code="KQ7M2X" create game="ludo" />);
    expect(queue()).toEqual([{ name: 'room_create', game: 'ludo' }]);
    rerender(<RoomView code="KQ7M2X" create game="ludo" />);
    expect(queue()).toHaveLength(1);
    expect(JSON.stringify(queue())).not.toContain('KQ7M2X');
  });

  it('notes a join as a join, for the game of the room', () => {
    fake = { ...fake, me: 2, lobby: lobby({ game: 'whot' }) };
    render(<RoomView code="WWW222" create={false} game="whot" />);
    expect(queue()).toEqual([{ name: 'room_join', game: 'whot' }]);
  });

  it('notes nothing before the player is in the room', () => {
    fake = { ...fake, me: null, lobby: null };
    render(<RoomView code="KQ7M2X" create game="ludo" />);
    expect(queue()).toEqual([]);
  });

  it('notes a game starting online, with how many are playing', () => {
    fake = { ...fake, me: 1, lobby: lobby({ started: true }) };
    render(<RoomView code="KQ7M2X" create game="ludo" />);
    expect(queue()).toContainEqual({ name: 'game_start', game: 'ludo', vs: 'online', players: 2 });
  });

  it('a Lagos Tycoon room is a tycoon game', () => {
    fake = { ...fake, me: 1, lobby: lobby({ game: undefined }) };
    render(<RoomView code="KQ7M2X" create game="monopoly" />);
    expect(queue()).toEqual([{ name: 'room_create', game: 'tycoon' }]);
  });

  it('says nothing when the player has not agreed', () => {
    setConsent('no');
    fake = { ...fake, me: 1, lobby: lobby({ started: true }) };
    render(<RoomView code="KQ7M2X" create game="ludo" />);
    expect(queue()).toEqual([]);
  });
});
