/**
 * Anonymous usage analytics (docs/analytics.md). Off until the player says yes, and always off when their browser asks not to
 * be tracked. An event is a name and a few fixed words or numbers (the schema is in packages/engine/src/analytics.ts, which
 * the server checks again): never a name, a room code or anything typed. The only identifier is a random install id that is
 * not tied to the profile or an account, and is dropped when the player says no.
 *
 * Events wait in a small queue on the phone and go in one request when the app is hidden, now and then, or when the phone
 * comes back online, so analytics costs a player almost no data and works around bad signal.
 */
import { MAX_BATCH, USAGE_GAMES, cleanEvent, cleanPath } from '@lagos/engine';
import type { UsageEvent, UsageGame } from '@lagos/engine';
import { roomsHttp } from './rooms-url';
import { loadSettings } from './settings';
import { startClock } from './play-clock';
import type { PlayMeta } from './play-clock';

export type Consent = 'yes' | 'no' | null;
interface Stored { consent: Consent; iid: string; queue: UsageEvent[] }

const KEY = 'lagos-tycoon:analytics:v1';
const QUEUE_MAX = 100;
const FLUSH_AT = 15;
const FLUSH_EVERY_MS = 60_000;

/** Analytics only runs where a rooms server is configured to receive it (a production build). Local and Wi-Fi hosts never send. */
export const analyticsConfigured = (): boolean => !!process.env.NEXT_PUBLIC_ROOMS_URL;

/** "Do not track" or Global Privacy Control: honoured as a no, and the question is not asked. */
export function dntOn(): boolean {
  if (typeof navigator === 'undefined') return false;
  const n = navigator as Navigator & { globalPrivacyControl?: boolean; msDoNotTrack?: string };
  return n.doNotTrack === '1' || (window as Window & { doNotTrack?: string }).doNotTrack === '1' || n.msDoNotTrack === '1' || n.globalPrivacyControl === true;
}

const newId = (): string => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('');

function read(): Stored {
  const blank: Stored = { consent: null, iid: '', queue: [] };
  try {
    const p = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Stored> | null;
    if (!p) return blank;
    return {
      consent: p.consent === 'yes' || p.consent === 'no' ? p.consent : null,
      iid: typeof p.iid === 'string' && /^[0-9a-f]{16}$/.test(p.iid) ? p.iid : '',
      queue: Array.isArray(p.queue) ? p.queue.map(cleanEvent).filter((e): e is UsageEvent => e !== null).slice(-QUEUE_MAX) : [],
    };
  } catch { return blank; }
}
function write(s: Stored): void { try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: nothing is kept */ } }

/** What the player chose, or null if they have not been asked. A browser's do-not-track setting counts as no. */
export function getConsent(): Consent { return dntOn() ? 'no' : read().consent; }

/** Saying no forgets the install id and anything not yet sent. Saying yes makes a fresh id. */
export function setConsent(c: 'yes' | 'no'): void {
  if (c === 'no') { write({ consent: 'no', iid: '', queue: [] }); return; }
  if (dntOn()) return;
  const s = read();
  write({ consent: 'yes', iid: s.iid || newId(), queue: s.queue });
}

/** A new random id, so past events can no longer be tied to this phone. */
export function resetId(): void { const s = read(); if (s.consent === 'yes') write({ ...s, iid: newId() }); }

const active = (): boolean => typeof window !== 'undefined' && analyticsConfigured() && getConsent() === 'yes';

let timer: ReturnType<typeof setTimeout> | null = null;
let sending = false;

/** Note one thing that happened. Does nothing unless the player said yes. Never throws. */
export function track(event: UsageEvent): void {
  try {
    if (!active()) return;
    const e = cleanEvent(event);
    if (!e) return;
    const s = read();
    if (s.consent !== 'yes') return;
    s.queue = [...s.queue, e].slice(-QUEUE_MAX);
    write(s);
    if (s.queue.length >= FLUSH_AT) void flush();
    else if (timer === null) timer = setTimeout(() => { timer = null; void flush(); }, FLUSH_EVERY_MS);
  } catch { /* analytics never gets in the way of a game */ }
}

/** Send what is waiting, in batches. What fails to send stays queued for next time. */
export async function flush(): Promise<void> {
  if (timer !== null) { clearTimeout(timer); timer = null; }
  if (sending || !active()) return;
  sending = true;
  try {
    for (;;) {
      const s = read();
      if (s.consent !== 'yes' || !s.iid || s.queue.length === 0) return;
      const batch = s.queue.slice(0, MAX_BATCH);
      const res = await fetch(`${roomsHttp()}/events`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ iid: s.iid, events: batch }), keepalive: true });
      if (!res.ok) { if (res.status === 400 || res.status === 403) { const now = read(); write({ ...now, queue: now.queue.slice(batch.length) }); } return; }
      const now = read(); // the queue may have grown while sending
      if (now.consent !== 'yes') return;
      write({ ...now, queue: now.queue.slice(batch.length) });
    }
  } catch { /* offline: try again later */ } finally { sending = false; }
}

/** A game begins: starts the game's clock (for its length) and notes it. `meta` says who against, in what mode, and how many. */
export function trackStart(game: UsageGame, meta: PlayMeta = {}): void {
  startClock(game, meta);
  track({ name: 'game_start', game, ...meta });
}

/** Note an event once per tab session for a key (a room joined, say), so a reload does not count it twice. */
export function trackOnce(key: string, event: UsageEvent): void {
  try {
    if (!active()) return;
    if (window.sessionStorage.getItem(`lt:once:${key}`) === '1') return;
    window.sessionStorage.setItem(`lt:once:${key}`, '1');
  } catch { /* no session storage: counts each time */ }
  track(event);
}

/** The usage name of a room's game kind. */
export const usageGame = (kind: string): UsageGame | undefined => (kind === 'monopoly' ? 'tycoon' : (USAGE_GAMES as readonly string[]).includes(kind) ? (kind as UsageGame) : undefined);

export const trackScreen = (pathname: string): void => track({ name: 'screen', path: cleanPath(pathname) });

/** The things a running app does for analytics: open, errors, and sending when the app is put away. Returns a way to stop. */
export function startAnalytics(): () => void {
  if (typeof window === 'undefined' || !active()) return () => {};
  try {
    if (window.sessionStorage.getItem('lt:opened') !== '1') {
      window.sessionStorage.setItem('lt:opened', '1');
      const standalone = window.matchMedia?.('(display-mode: standalone)').matches === true;
      track({ name: 'app_open', lang: loadSettings().language, standalone, ...(process.env.NEXT_PUBLIC_APP_VERSION ? { v: process.env.NEXT_PUBLIC_APP_VERSION } : {}) });
    }
  } catch { /* no session storage: counts each page load */ }
  let errors = 0; // a loop of errors must not become a flood of events
  const fail = (kind: 'js' | 'promise') => () => { if (errors++ < 5) track({ name: 'error', kind, path: cleanPath(window.location.pathname) }); };
  const onError = fail('js'), onRejection = fail('promise');
  const onHide = () => { if (document.visibilityState === 'hidden') void flush(); };
  const onOnline = () => { void flush(); };
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onOnline);
  window.addEventListener('online', onOnline);
  return () => {
    window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection);
    document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onOnline); window.removeEventListener('online', onOnline);
  };
}

