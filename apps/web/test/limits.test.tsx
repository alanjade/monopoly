// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }) }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import { GuestLimitScreen, LimitNotice, LimitScreen, OnlineScreen, RoomProblem } from '@/components/screens/Online';
import RoomView from '@/components/RoomView';
import { fetchLimit, guestBlocked, noteOnlineFinish, requestBonus, waitText } from '@/lib/limits';
import { useRoom } from '@/lib/online';
import { makeT } from '@/lib/i18n';
import { DEFAULT_SETTINGS, saveSettings } from '@/lib/settings';

const SIGNED_IN = { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, userId: 'u1', email: 'a@b.co' };
const signIn = () => window.localStorage.setItem('lagos-tycoon:auth:v1', JSON.stringify(SIGNED_IN));
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
const limit = { used: 5, allowed: 5, resetAt: Date.now() + 3 * 3_600_000 + 20 * 60_000 };

beforeEach(() => { window.localStorage.clear(); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon'); vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', 'wss://rooms.example.workers.dev'); }); // accounts count on the internet; a laptop host has none
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('guest limit (on this phone)', () => {
  it('is off unless NEXT_PUBLIC_GUEST_ONLINE_GAMES is set', () => {
    noteOnlineFinish(); noteOnlineFinish();
    expect(guestBlocked()).toBe(false);
  });
  it('blocks a guest after the day’s games, not before, and starts again the next Lagos day', () => {
    vi.stubEnv('NEXT_PUBLIC_GUEST_ONLINE_GAMES', '1');
    const t0 = Date.UTC(2026, 11, 13, 12, 0);
    expect(guestBlocked(t0)).toBe(false);
    noteOnlineFinish(t0);
    expect(guestBlocked(t0)).toBe(true);
    expect(guestBlocked(Date.UTC(2026, 11, 13, 22, 59))).toBe(true);   // still the 13th in Lagos
    expect(guestBlocked(Date.UTC(2026, 11, 13, 23, 1))).toBe(false);  // the 14th
  });
  it('never applies to a signed-in player, and the phone does not count for them (the server does)', () => {
    vi.stubEnv('NEXT_PUBLIC_GUEST_ONLINE_GAMES', '0');
    signIn();
    expect(guestBlocked()).toBe(false);
    noteOnlineFinish();
    expect(window.localStorage.getItem('lagos-tycoon:guest-online:v1')).toBeNull();
  });
  it('RoomView turns a blocked guest away from a new seat, but not from a room they are already in', async () => {
    vi.stubEnv('NEXT_PUBLIC_GUEST_ONLINE_GAMES', '0');
    window.localStorage.setItem('lagos-tycoon:player-name', 'Tunde');
    vi.stubGlobal('WebSocket', class { static OPEN = 1; readyState = 0; constructor() {} send() {} close() {} });
    const a = render(<RoomView code="K7M2QX" create={false} />);
    expect(await screen.findByText(makeT('en')('limit.guestTitle'))).toBeTruthy();
    a.unmount();
    window.localStorage.setItem('lagos-tycoon:room:K7M2QX', 'seat-token');
    render(<RoomView code="K7M2QX" create={false} />);
    expect(await screen.findByText(/Joining room/)).toBeTruthy();
  });
});

describe('talking to the room server', () => {
  it('fetchLimit sends the sign-in token and returns the numbers; a broken server is null', async () => {
    signIn();
    const f = vi.fn(async () => json({ enabled: true, signedIn: true, free: 5, used: 2, allowed: 5, resetAt: 1 }));
    vi.stubGlobal('fetch', f);
    expect(await fetchLimit()).toMatchObject({ used: 2, allowed: 5 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/limit$/);
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
    expect(await fetchLimit()).toBeNull();
  });
  it('requestBonus: ok, unavailable (no ads yet), or failed', async () => {
    signIn();
    vi.stubGlobal('fetch', vi.fn(async () => json({ ok: true })));
    expect(await requestBonus()).toBe('ok');
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'ads_unavailable' }, 501)));
    expect(await requestBonus()).toBe('unavailable');
    vi.stubGlobal('fetch', vi.fn(async () => json({}, 503)));
    expect(await requestBonus()).toBe('failed');
    window.localStorage.clear();
    expect(await requestBonus()).toBe('failed'); // signed out
  });
  it('waitText in hours and minutes, in the chosen language', () => {
    expect(waitText(1_000 + 3 * 3_600_000 + 20 * 60_000, 1_000, makeT('en'))).toBe('3 h 20 min');
    expect(waitText(1_000 + 45 * 60_000, 1_000, makeT('en'))).toBe('45 min');
    expect(waitText(1_000 + 10, 1_000, makeT('en'))).toBe('1 min');
    expect(waitText(1_000 + 90 * 60_000, 1_000, makeT('ha'))).toBe('awa 1 minti 30');
  });
});

/** A WebSocket we can drive by hand. */
class FakeSocket {
  static all: FakeSocket[] = [];
  static OPEN = 1;
  readyState = 1; sent: string[] = [];
  onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: (() => void) | null = null;
  constructor(public url: string) { FakeSocket.all.push(this); }
  send(s: string) { this.sent.push(s); }
  close() { this.readyState = 3; }
  say(m: unknown) { act(() => this.onmessage?.({ data: JSON.stringify(m) })); }
}

describe('hello and the limit error', () => {
  beforeEach(() => { FakeSocket.all = []; vi.stubGlobal('WebSocket', FakeSocket); });

  it('a guest says hello at once with no token', () => {
    renderHook(() => useRoom('KQ7M2X', 'Tunde'));
    const ws = FakeSocket.all[0]!; act(() => ws.onopen?.());
    expect(JSON.parse(ws.sent[0]!)).not.toHaveProperty('auth');
  });
  it('a signed-in player sends their token so the room can count their games', async () => {
    signIn();
    renderHook(() => useRoom('KQ7M2X', 'Tunde'));
    const ws = FakeSocket.all[0]!; act(() => ws.onopen?.());
    await waitFor(() => expect(ws.sent).toHaveLength(1));
    expect(JSON.parse(ws.sent[0]!)).toMatchObject({ t: 'hello', auth: 'tok' });
  });
  it('the limit error before we are in is final, and carries the numbers', () => {
    const hook = renderHook(() => useRoom('KQ7M2X', 'Tunde'));
    const ws = FakeSocket.all[0]!; act(() => ws.onopen?.());
    ws.say({ t: 'error', code: 'limit', message: 'x', limit });
    expect(hook.result.current.fatal).toMatchObject({ code: 'limit', limit: { used: 5, allowed: 5 } });
  });
  it('a limit notice after a finished game is not fatal: the room stays open, and the notice can be dismissed', () => {
    const hook = renderHook(() => useRoom('KQ7M2X', 'Tunde'));
    const ws = FakeSocket.all[0]!; act(() => ws.onopen?.());
    expect(hook.result.current.limitHit).toBeNull();
    ws.say({ t: 'limit', limit });
    expect(hook.result.current.limitHit).toMatchObject({ used: 5, allowed: 5 });
    expect(hook.result.current.fatal).toBeNull();
    act(() => hook.result.current.dismissLimit());
    expect(hook.result.current.limitHit).toBeNull();
  });
});

describe('the last free game notice', () => {
  it('says it was the last free game, how long until more, and goes away on Got it', () => {
    const onDismiss = vi.fn();
    render(<LimitNotice limit={{ used: 5, allowed: 5, resetAt: Date.now() + 3 * 3_600_000 + 20 * 60_000 }} onDismiss={onDismiss} />);
    const t = makeT('en');
    expect(screen.getByRole('status').textContent).toContain(t('limit.noticeTitle'));
    expect(screen.getByRole('status').textContent).toMatch(/all 5 free online games/);
    expect(screen.getByRole('status').textContent).toMatch(/3 h 2\d min/);
    fireEvent.click(screen.getByRole('button', { name: t('host.ok') }));
    expect(onDismiss).toHaveBeenCalled();
  });
  it('speaks the player’s language', () => {
    saveSettings({ ...DEFAULT_SETTINGS, language: 'ha' });
    render(<LimitNotice limit={{ used: 3, allowed: 3, resetAt: Date.now() + 45 * 60_000 }} onDismiss={() => {}} />);
    expect(screen.getByRole('status').textContent).toContain(makeT('ha')('limit.noticeTitle'));
  });
  it('shows over the finished game in a real room, without replacing it', async () => {
    window.localStorage.setItem('lagos-tycoon:player-name', 'Tunde');
    FakeSocket.all = []; vi.stubGlobal('WebSocket', FakeSocket);
    render(<RoomView code="K7M2QX" create={false} />);
    const ws = FakeSocket.all[0]!; act(() => ws.onopen?.());
    ws.say({ t: 'limit', limit });
    expect((await screen.findByRole('status')).textContent).toContain(makeT('en')('limit.noticeTitle'));
    expect(screen.queryByText(makeT('en')('limit.title', { n: 5 }))).toBeNull(); // not the full limit screen
  });
});

describe('limit screens', () => {
  it('RoomProblem shows the limit screen with the count and the wait', () => {
    render(<RoomProblem error={{ t: 'error', code: 'limit', message: 'x', limit }} code="K7M2QX" />);
    expect(screen.getByRole('heading', { name: 'You’ve finished 5 online games today' })).toBeTruthy();
    expect(screen.getByText(/in 3 h \d+ min\. Offline games are always free\./)).toBeTruthy();
    expect(screen.getByText('Play offline').getAttribute('href')).toBe('/setup');
  });
  it('Play offline goes to the game that was being joined', () => {
    for (const [game, href] of [['monopoly', '/setup'], ['ludo', '/ludo'], ['whot', '/whot'], ['draughts', '/draughts'], ['ayo', '/ayo'], ['snakes', '/snakes']] as const) {
      render(<><LimitScreen limit={limit} game={game} /></>);
      expect(screen.getByText('Play offline').getAttribute('href'), game).toBe(href);
      cleanup();
    }
  });
  it('takes the game from the server when the visit did not say (joined by code)', () => {
    render(<RoomProblem error={{ t: 'error', code: 'limit', message: 'x', limit, game: 'ludo' }} code="K7M2QX" />);
    expect(screen.getByText('Play offline').getAttribute('href')).toBe('/ludo');
  });
  it('the ad button asks the server for a bonus, and says so when there are no ads yet', async () => {
    signIn();
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'ads_unavailable' }, 501)));
    render(<LimitScreen limit={limit} />);
    await act(async () => { fireEvent.click(screen.getByText('Watch an ad for one more game')); });
    expect((await screen.findByRole('alert')).textContent).toBe(makeT('en')('limit.adNone'));
  });
  it('a granted bonus reloads the page so the player can join again', async () => {
    signIn();
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload });
    vi.stubGlobal('fetch', vi.fn(async () => json({ ok: true })));
    render(<LimitScreen limit={limit} />);
    await act(async () => { fireEvent.click(screen.getByText('Watch an ad for one more game')); });
    await waitFor(() => expect(reload).toHaveBeenCalled());
  });
  it('the limit screen in Hausa and the guest screen in Igbo', async () => {
    saveSettings({ ...DEFAULT_SETTINGS, language: 'ha' });
    const a = render(<LimitScreen limit={limit} />);
    expect(await screen.findByRole('heading', { name: 'Ka kammala wasannin intanet 5 yau' })).toBeTruthy();
    a.unmount();
    saveSettings({ ...DEFAULT_SETTINGS, language: 'ig' });
    render(<GuestLimitScreen />);
    expect(await screen.findByRole('heading', { name: 'Banye ka ị gaa n’ihu na-egwu n’ịntanetị' })).toBeTruthy();
  });
  it('the Online screen says how many free games are left, only when signed in and the limit is on', async () => {
    signIn();
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.endsWith('/limit') ? json({ enabled: true, signedIn: true, free: 5, used: 3, allowed: 5, resetAt: 1 }) : json({ rooms: [] }))));
    render(<OnlineScreen />);
    expect(await screen.findByText('2 of 5 free online games left today')).toBeTruthy();
    cleanup();
    vi.stubGlobal('fetch', vi.fn(async (u: string) => (u.endsWith('/limit') ? json({ enabled: false }) : json({ rooms: [] }))));
    render(<OnlineScreen />);
    await act(async () => {});
    expect(screen.queryByText(/free online games left/)).toBeNull();
  });

  it('Back on the limit, guest-limit and sign-in screens goes to the online page of the game being joined, never into the room', () => {
    const back = () => screen.getByText('Back').closest('a')!.getAttribute('href');
    render(<LimitScreen game="whot" />); expect(back()).toBe('/online#whot'); cleanup();
    render(<GuestLimitScreen game="ludo" />); expect(back()).toBe('/online#ludo'); cleanup();
    render(<RoomProblem code="KQ7M2X" game="draughts" error={{ t: 'error', code: 'sign_in', message: 'Sign in' }} />); expect(back()).toBe('/online#draughts'); cleanup();
    render(<LimitScreen />); expect(back()).toBe('/online');
  });
});
