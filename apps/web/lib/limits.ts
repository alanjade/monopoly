import { lagosDay } from '@lagos/engine';
import type { LimitInfo } from '@lagos/engine';
import { freshAuth, loadAuth } from './auth';
import { roomsHttp } from './online';
import type { T } from './i18n';

/**
 * The daily limit on finished online games, as the app sees it. The room server counts and enforces it for signed-in players
 * (they cannot reset it from the phone). Guests have no account to count against, so their small limit lives on the phone:
 * it keeps honest players honest, and clearing the app's data gets round it. Set NEXT_PUBLIC_GUEST_ONLINE_GAMES to turn it on.
 */
const GUEST_KEY = 'lagos-tycoon:guest-online:v1';

/** Online games a guest may finish per day, or null for no limit (the default). */
export function guestFree(): number | null {
  const v = process.env.NEXT_PUBLIC_GUEST_ONLINE_GAMES;
  if (v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : null;
}

function guestCount(now = Date.now()): number {
  try {
    const s = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? 'null') as { day?: string; n?: number } | null;
    return s && s.day === lagosDay(now) && typeof s.n === 'number' ? s.n : 0;
  } catch { return 0; }
}

/** True when a guest has used the day's online games. Signed-in players are the server's business, not this check's. */
export const guestBlocked = (now = Date.now()): boolean => { const f = guestFree(); return f !== null && !loadAuth() && guestCount(now) >= f; };

/** A finished (or quit) online game: count it for a guest. For a signed-in player the room server has counted it already. */
export function noteOnlineFinish(now = Date.now()): void {
  if (loadAuth()) return;
  try { window.localStorage.setItem(GUEST_KEY, JSON.stringify({ day: lagosDay(now), n: guestCount(now) + 1 })); } catch { /* private mode */ }
}

export interface LimitStatus { enabled: boolean; signedIn: boolean; free: number; used?: number; allowed?: number; resetAt?: number }

/** Today's numbers from the room server, or null when it cannot be reached. */
export async function fetchLimit(): Promise<LimitStatus | null> {
  try {
    const auth = await freshAuth();
    const res = await fetch(`${roomsHttp()}/limit`, { cache: 'no-store', headers: auth ? { authorization: `Bearer ${auth.accessToken}` } : {} });
    return res.ok ? ((await res.json()) as LimitStatus) : null;
  } catch { return null; }
}

/** One more game for a watched ad. 'unavailable': no ads are wired up on this server yet. */
export async function requestBonus(): Promise<'ok' | 'unavailable' | 'failed' | 'cap'> {
  try {
    const auth = await freshAuth();
    if (!auth) return 'failed';
    const res = await fetch(`${roomsHttp()}/bonus`, { method: 'POST', headers: { authorization: `Bearer ${auth.accessToken}` } });
    return res.ok ? 'ok' : res.status === 501 ? 'unavailable' : res.status === 429 ? 'cap' : 'failed';
  } catch { return 'failed'; }
}

/** "3 h 20 min" or "45 min": how long until the count starts again. */
export function waitText(resetAt: LimitInfo['resetAt'], now: number, t: T): string {
  const minutes = Math.max(1, Math.ceil((resetAt - now) / 60000));
  const h = Math.floor(minutes / 60); const m = minutes % 60;
  return h > 0 ? t('limit.hm', { h, m }) : t('limit.m', { m });
}
