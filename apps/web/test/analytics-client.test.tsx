// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, back: vi.fn(), replace: vi.fn() }), usePathname: () => '/ludo' }));
vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

import Setup from '@/app/setup/page';
import { AnalyticsPrompt } from '@/components/AnalyticsPrompt';
import { ProfileScreen, StatsCard } from '@/components/screens/Profile';
import { SettingsPage } from '@/components/screens/Prefs';
import { flush, getConsent, resetId, setConsent, startAnalytics, track, trackOnce, trackStart, usageGame } from '@/lib/analytics';
import { HISTORY_MAX, addPlayed, duration, loadHistory, statsOf } from '@/lib/history';
import type { Played } from '@/lib/history';
import { loadProfile, recordGame } from '@/lib/profile';
import { startClock, stopClock } from '@/lib/play-clock';

const KEY = 'lagos-tycoon:analytics:v1';
const stored = () => JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as { consent: string | null; iid: string; queue: Array<Record<string, unknown>> } | null;
const queued = () => (stored()?.queue ?? []).map((e) => e.name);
const fetchMock = vi.fn();

beforeEach(() => {
  window.localStorage.clear(); window.sessionStorage.clear(); push.mockClear();
  process.env.NEXT_PUBLIC_ROOMS_URL = 'wss://rooms.example';
  fetchMock.mockReset(); fetchMock.mockResolvedValue({ ok: true, status: 204 });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('navigator', { ...navigator, doNotTrack: null, globalPrivacyControl: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); delete process.env.NEXT_PUBLIC_ROOMS_URL; });

describe('consent comes first', () => {
  it('records nothing and sends nothing until the player says yes', async () => {
    track({ name: 'app_open' }); trackStart('ludo', { vs: 'bot' });
    expect(stored()).toBeNull();
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(getConsent()).toBeNull();
  });

  it('records nothing after a no, and a no throws away the install id and anything waiting', () => {
    setConsent('yes'); track({ name: 'app_open' });
    expect(stored()!.iid).toMatch(/^[0-9a-f]{16}$/);
    expect(queued()).toEqual(['app_open']);
    setConsent('no');
    expect(stored()).toEqual({ consent: 'no', iid: '', queue: [] });
    track({ name: 'app_open' });
    expect(queued()).toEqual([]);
  });

  it('does nothing in a build with no rooms server to send to', () => {
    delete process.env.NEXT_PUBLIC_ROOMS_URL;
    setConsent('yes'); track({ name: 'app_open' });
    expect(queued()).toEqual([]);
  });

  it('honours do-not-track and Global Privacy Control as a no, and ignores a yes', () => {
    for (const flag of [{ doNotTrack: '1' }, { globalPrivacyControl: true }]) {
      window.localStorage.clear();
      vi.stubGlobal('navigator', { ...navigator, doNotTrack: null, globalPrivacyControl: false, ...flag });
      setConsent('yes'); track({ name: 'app_open' });
      expect(getConsent()).toBe('no');
      expect(stored()).toBeNull();
    }
  });

  it('a new id after a reset, so earlier events cannot be tied to this phone', () => {
    setConsent('yes');
    const before = stored()!.iid;
    resetId();
    expect(stored()!.iid).not.toBe(before);
    expect(stored()!.iid).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('what is queued and sent', () => {
  beforeEach(() => setConsent('yes'));

  it('keeps only schema fields, and reduces a path to a screen', () => {
    track({ name: 'screen', path: '/room?code=KQ7M2X', playerName: 'Tunde', room: 'KQ7M2X' } as never);
    expect(stored()!.queue).toEqual([{ name: 'screen', path: '/room' }]);
    expect(JSON.stringify(stored())).not.toMatch(/Tunde|KQ7M2X/);
  });

  it('sends one batch with the id, as plain text so no preflight is needed, and clears what was sent', async () => {
    track({ name: 'app_open' }); track({ name: 'game_start', game: 'whot', vs: 'bot' });
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://rooms.example/events');
    expect(init).toMatchObject({ method: 'POST', keepalive: true, headers: { 'content-type': 'text/plain' } });
    expect(JSON.parse(init.body)).toEqual({ iid: stored()!.iid, events: [{ name: 'app_open' }, { name: 'game_start', game: 'whot', vs: 'bot' }] });
    expect(queued()).toEqual([]);
  });

  it('sends nothing when there is nothing to send', async () => { await flush(); expect(fetchMock).not.toHaveBeenCalled(); });

  it('sends in batches of 20, so a long offline spell goes out in a few small requests', async () => {
    for (let i = 0; i < 14; i++) track({ name: 'screen', path: '/' }); // under the auto-send threshold
    window.localStorage.setItem(KEY, JSON.stringify({ ...stored(), queue: Array.from({ length: 45 }, () => ({ name: 'screen', path: '/' })) }));
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.map((c) => JSON.parse(c[1].body).events.length)).toEqual([20, 20, 5]);
    expect(queued()).toEqual([]);
  });

  it('keeps the queue when the phone is offline, and sends it when it can', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    track({ name: 'app_open' });
    await flush();
    expect(queued()).toEqual(['app_open']);
    await flush();
    expect(queued()).toEqual([]);
  });

  it('keeps the queue on a server error, but drops a batch the server will never accept', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    track({ name: 'app_open' });
    await flush();
    expect(queued()).toEqual(['app_open']);
    fetchMock.mockResolvedValueOnce({ ok: false, status: 400 });
    await flush();
    expect(queued()).toEqual([]);
  });

  it('never grows past 100 waiting events, dropping the oldest', () => {
    window.localStorage.setItem(KEY, JSON.stringify({ ...stored(), queue: Array.from({ length: 100 }, () => ({ name: 'screen', path: '/' })) }));
    track({ name: 'error', kind: 'js' });
    expect(stored()!.queue).toHaveLength(100);
    expect(stored()!.queue.at(-1)).toEqual({ name: 'error', kind: 'js' });
  });

  it('sends by itself at 15 waiting events, and otherwise a minute after the first', async () => {
    for (let i = 0; i < 15; i++) track({ name: 'screen', path: '/' });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    window.localStorage.clear(); setConsent('yes'); fetchMock.mockClear();
    vi.useFakeTimers();
    track({ name: 'app_open' });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(fetchMock).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a flush while one is running does not send the same events twice', async () => {
    track({ name: 'app_open' });
    let release!: () => void;
    fetchMock.mockReturnValueOnce(new Promise((r) => { release = () => r({ ok: true, status: 204 }); }));
    const a = flush(); const b = flush();
    release(); await Promise.all([a, b]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('counts a thing once per tab session with trackOnce, and maps room kinds to games', () => {
    trackOnce('room:ABC', { name: 'room_join', game: 'ludo' }); trackOnce('room:ABC', { name: 'room_join', game: 'ludo' });
    expect(queued()).toEqual(['room_join']);
    expect(usageGame('monopoly')).toBe('tycoon'); expect(usageGame('ayo')).toBe('ayo'); expect(usageGame('chess')).toBeUndefined();
  });
});

describe('the running app', () => {
  beforeEach(() => setConsent('yes'));

  it('notes an app open once per session, with the language, and standalone only when it is an installed app', () => {
    const stop = startAnalytics(); stop();
    const stop2 = startAnalytics(); stop2();
    expect(stored()!.queue).toEqual([{ name: 'app_open', lang: 'en' }]);
    window.localStorage.clear(); window.sessionStorage.clear(); setConsent('yes');
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('standalone') }));
    startAnalytics()();
    expect(stored()!.queue).toEqual([{ name: 'app_open', lang: 'en', standalone: true }]);
  });

  it('counts errors, at most five a session, with the screen and never the message', () => {
    const stop = startAnalytics();
    for (let i = 0; i < 9; i++) window.dispatchEvent(new ErrorEvent('error', { message: 'secret thing Tunde typed' }));
    window.dispatchEvent(new Event('unhandledrejection'));
    stop();
    const errors = stored()!.queue.filter((e) => e.name === 'error');
    expect(errors).toHaveLength(5);
    expect(errors[0]).toEqual({ name: 'error', kind: 'js', path: '/' });
    expect(JSON.stringify(stored())).not.toMatch(/secret|Tunde/);
  });

  it('sends when the app is put away, and when the phone comes back online', async () => {
    const stop = startAnalytics(); track({ name: 'screen', path: '/' });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    track({ name: 'screen', path: '/ludo' });
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    stop();
  });

  it('stops listening when told to', () => {
    const stop = startAnalytics(); stop();
    const before = stored()!.queue.length;
    window.dispatchEvent(new ErrorEvent('error', { message: 'x' }));
    expect(stored()!.queue).toHaveLength(before);
  });
});

describe('finishing a game: the profile, the player’s own stats and the usage numbers', () => {
  it('records the game in the history, with its length, even when nobody agreed to analytics', () => {
    startClock('ludo', { vs: 'bot', mode: 'naija', players: 4 });
    expect(recordGame('ludo:1', true, 'ludo')).toBe(true);
    const h = loadHistory();
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({ game: 'ludo', won: true, online: false });
    expect(typeof h[0]!.seconds).toBe('number');
    expect(stored()).toBeNull(); // no consent: nothing queued, no id made
  });

  it('with consent, sends what kind of game it was and how long it took, but not who won it by name', () => {
    setConsent('yes');
    vi.spyOn(Date, 'now').mockReturnValueOnce(1_000_000).mockReturnValue(1_000_000 + 125_000);
    startClock('draughts', { vs: 'bot', mode: 'classic', players: 2 });
    recordGame('draughts:1', false, 'draughts');
    expect(stored()!.queue).toEqual([{ name: 'game_finish', game: 'draughts', result: 'loss', vs: 'bot', mode: 'classic', players: 2, seconds: 125 }]);
  });

  it('an online game says so, from its key, without knowing the start', () => {
    setConsent('yes');
    recordGame('room:KQ7M2X', true, 'whot');
    expect(stored()!.queue).toEqual([{ name: 'game_finish', game: 'whot', result: 'win', vs: 'online' }]);
    expect(JSON.stringify(stored())).not.toContain('KQ7M2X');
    expect(loadHistory()[0]).toMatchObject({ online: true });
  });

  it('counts a game once, however often it is reported', () => {
    setConsent('yes');
    recordGame('ayo:1', true, 'ayo'); recordGame('ayo:1', true, 'ayo');
    expect(loadHistory()).toHaveLength(1);
    expect(queued()).toEqual(['game_finish']);
  });

  it('the clock is read once: a second game does not inherit the first one’s length', () => {
    startClock('snakes', { vs: 'local', players: 2 });
    expect(stopClock('snakes')).not.toBeNull();
    expect(stopClock('snakes')).toBeNull();
  });

  it('ignores a clock from the future or one that is broken', () => {
    window.sessionStorage.setItem('lt:play:ludo', JSON.stringify({ at: Date.now() + 99999 }));
    expect(stopClock('ludo')).toBeNull();
    window.sessionStorage.setItem('lt:play:ludo', '{nope');
    expect(stopClock('ludo')).toBeNull();
  });

  it('a game that has no game id (old code paths) is counted but not analysed', () => {
    setConsent('yes');
    recordGame('legacy', true);
    expect(loadProfile().games).toBe(1);
    expect(queued()).toEqual([]);
    expect(loadHistory()).toEqual([]);
  });
});

describe('the player’s own stats', () => {
  const DAY = 24 * 3600 * 1000;
  const at = (daysAgo: number, won: boolean, game: Played['game'] = 'ludo', seconds?: number, online = false): Played => ({ game, won, at: 1_800_000_000_000 - daysAgo * DAY, online, ...(seconds !== undefined ? { seconds } : {}) });
  const now = 1_800_000_000_000;

  it('shows the last ten newest first, and the run you are on', () => {
    const h = [at(5, false), at(4, true), at(3, true), at(2, true), at(1, true)];
    const s = statsOf(h, now);
    expect(s.form).toEqual([true, true, true, true, false]);
    expect(s.streak).toEqual({ won: true, n: 4 });
    expect(s.bestWins).toBe(4);
    expect(statsOf([at(2, true), at(1, false), at(0.5, false)], now).streak).toEqual({ won: false, n: 2 });
    expect(statsOf(Array.from({ length: 30 }, (_, i) => at(30 - i, i % 2 === 0)), now).form).toHaveLength(10);
  });

  it('finds the best winning run even when it is not the current one', () => {
    const h = [at(9, true), at(8, true), at(7, true), at(6, false), at(5, true), at(4, false)];
    expect(statsOf(h, now).bestWins).toBe(3);
    expect(statsOf(h, now).streak).toEqual({ won: false, n: 1 });
  });

  it('adds up time only for games whose length is known, and counts the week and online games', () => {
    const s = statsOf([at(1, true, 'ludo', 600), at(2, true, 'whot', 300, true), at(3, false, 'whot'), at(10, true, 'ayo', 60)], now);
    expect(s.seconds).toBe(960);
    expect(s.week).toBe(3);
    expect(s.online).toBe(1);
    expect(s.total).toBe(4);
  });

  it('names the most played game, the first one on a tie, and nothing with no games', () => {
    expect(statsOf([at(1, true, 'whot'), at(2, true, 'whot'), at(3, true, 'ludo')], now).favourite).toBe('whot');
    expect(statsOf([at(1, true, 'whot'), at(2, true, 'ludo')], now).favourite).toBe('ludo'); // ludo comes before whot
    expect(statsOf([], now)).toMatchObject({ total: 0, favourite: null, streak: null, form: [], bestWins: 0, seconds: 0 });
  });

  it('does not count a game dated in the future as this week', () => {
    expect(statsOf([{ game: 'ludo', won: true, at: now + DAY, online: false }], now).week).toBe(0);
  });

  it('reads history back safely, and keeps only the latest 100', () => {
    window.localStorage.setItem('lagos-tycoon:history:v1', JSON.stringify([null, 5, { game: 'chess', won: true, at: 1 }, { game: 'ludo', won: 'yes', at: 1 }, { game: 'ludo', won: true, at: -1 }, { game: 'ludo', won: true, at: 5, seconds: -4 }, { game: 'ayo', won: false, at: 6, seconds: 12.7, online: true }]));
    expect(loadHistory()).toEqual([{ game: 'ludo', won: true, at: 5, online: false }, { game: 'ayo', won: false, at: 6, online: true, seconds: 12 }]);
    window.localStorage.setItem('lagos-tycoon:history:v1', '{broken');
    expect(loadHistory()).toEqual([]);
    window.localStorage.removeItem('lagos-tycoon:history:v1');
    for (let i = 1; i <= HISTORY_MAX + 20; i++) addPlayed({ game: 'ludo', won: true, at: i, online: false });
    const h = loadHistory();
    expect(h).toHaveLength(HISTORY_MAX);
    expect(h[0]!.at).toBe(21);
  });

  it('says a length the same way in every language', () => {
    expect([0, 20, 59, 60, 600, 3599, 3600, 7800].map(duration)).toEqual(['0 min', '<1 min', '<1 min', '1 min', '10 min', '59 min', '1 h 00 min', '2 h 10 min']);
  });

  it('the stats card shows form, streak and time, and nothing before the first game', () => {
    const { container, rerender } = render(<StatsCard stats={statsOf([], now)} />);
    expect(container.textContent).toBe('');
    rerender(<StatsCard stats={statsOf([at(3, false, 'ayo', 120), at(2, true, 'whot', 300), at(1, true, 'whot', 600)], now)} />);
    expect(screen.getByLabelText('Your last 3 games, newest first').textContent).toBe('WWL');
    expect(screen.getByText('Winning streak').nextSibling!.textContent).toBe('2');
    expect(screen.getByText('Time played').nextSibling!.textContent).toBe('17 min');
    expect(screen.getByText('Most played').nextSibling!.textContent).toBe('Whot!');
    expect(screen.queryByText('Games online')).toBeNull();
  });

  it('the profile shows the card once a game has been finished on this phone', () => {
    const { unmount } = render(<ProfileScreen />);
    expect(screen.queryByText('Your stats')).toBeNull();
    unmount();
    recordGame('ludo:1', true, 'ludo');
    render(<ProfileScreen />);
    expect(screen.getByText('Your stats')).toBeTruthy();
  });
});

describe('asking, and changing your mind', () => {
  it('asks once on the game list, and a yes starts counting', () => {
    render(<AnalyticsPrompt />);
    expect(screen.getByText('Help improve the games?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Yes, share' }));
    expect(getConsent()).toBe('yes');
    expect(screen.queryByText('Help improve the games?')).toBeNull();
    cleanup();
    render(<AnalyticsPrompt />);
    expect(screen.queryByText('Help improve the games?')).toBeNull(); // not asked again
  });

  it('a no is remembered and nothing is kept', () => {
    render(<AnalyticsPrompt />);
    fireEvent.click(screen.getByRole('button', { name: 'No thanks' }));
    expect(stored()).toEqual({ consent: 'no', iid: '', queue: [] });
  });

  it('does not ask where analytics is off, or when the browser says do not track', () => {
    delete process.env.NEXT_PUBLIC_ROOMS_URL;
    render(<AnalyticsPrompt />);
    expect(screen.queryByText('Help improve the games?')).toBeNull();
    cleanup();
    process.env.NEXT_PUBLIC_ROOMS_URL = 'wss://rooms.example';
    vi.stubGlobal('navigator', { ...navigator, doNotTrack: '1' });
    render(<AnalyticsPrompt />);
    expect(screen.queryByText('Help improve the games?')).toBeNull();
  });

  it('Settings has a switch that changes when Save is tapped, not before', () => {
    setConsent('yes');
    render(<SettingsPage />);
    const sw = screen.getByRole('switch', { name: 'Share anonymous usage' });
    expect(sw.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(sw);
    expect(getConsent()).toBe('yes');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(getConsent()).toBe('no');
  });

  it('the Settings switch is not there in a build that does not send, and is off with a note under do-not-track', () => {
    delete process.env.NEXT_PUBLIC_ROOMS_URL;
    render(<SettingsPage />);
    expect(screen.queryByRole('switch', { name: 'Share anonymous usage' })).toBeNull();
    cleanup();
    process.env.NEXT_PUBLIC_ROOMS_URL = 'wss://rooms.example';
    vi.stubGlobal('navigator', { ...navigator, doNotTrack: '1' });
    render(<SettingsPage />);
    expect(screen.getByRole('switch', { name: 'Share anonymous usage' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByText(/asks sites not to track you/)).toBeTruthy();
  });
});

describe('a game starting is noted under the same conditions its finish is', () => {
  it('Lagos Tycoon: against bots, or only people on this phone', () => {
    setConsent('yes');
    render(<Setup />);
    fireEvent.click(screen.getByRole('button', { name: /Start game/ }));
    const e = stored()!.queue.find((x) => x.name === 'game_start')!;
    expect(e).toMatchObject({ game: 'tycoon', vs: 'bot' });
    expect(typeof e.players).toBe('number');
    expect(JSON.stringify(e)).not.toMatch(/Tunde|Amaka|Chidi|Bisi/);
    expect(push).toHaveBeenCalledWith('/play');
  });
});
