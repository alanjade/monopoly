/**
 * The player's recent games, kept on this phone only: which game, won or not, when, how long, online or not. It feeds the
 * stats on the profile. It is never sent anywhere and is not part of the profile that sign-in syncs, so it starts empty on a
 * new phone. The totals in the profile (games and wins) are the long record; this is the recent detail.
 */
import { GAME_IDS } from './profile';
import type { GameId } from './profile';

export interface Played { game: GameId; won: boolean; at: number; seconds?: number; online: boolean }
const KEY = 'lagos-tycoon:history:v1';
export const HISTORY_MAX = 100;

export function loadHistory(): Played[] {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((x): Played[] => {
      const p = x as Partial<Played> | null;
      if (!p || !GAME_IDS.includes(p.game as GameId) || typeof p.won !== 'boolean' || typeof p.at !== 'number' || !(p.at > 0)) return [];
      const seconds = typeof p.seconds === 'number' && Number.isFinite(p.seconds) && p.seconds >= 0 ? Math.floor(p.seconds) : undefined;
      return [{ game: p.game as GameId, won: p.won, at: p.at, online: p.online === true, ...(seconds !== undefined ? { seconds } : {}) }];
    }).slice(-HISTORY_MAX);
  } catch { return []; }
}

export function addPlayed(p: Played): void {
  try { window.localStorage.setItem(KEY, JSON.stringify([...loadHistory(), p].slice(-HISTORY_MAX))); } catch { /* private mode: the stats last until the page closes */ }
}

export function clearHistory(): void { try { window.localStorage.removeItem(KEY); } catch { /* ignore */ } }

export interface Stats {
  total: number;
  /** The last ten results, newest first: true is a win. */
  form: boolean[];
  /** The run you are on: wins or losses in a row, newest game back. */
  streak: { won: boolean; n: number } | null;
  /** The longest run of wins in the history. */
  bestWins: number;
  /** Time in games whose length is known, in seconds. */
  seconds: number;
  /** The game played most (the earliest of any tie), or null with no games. */
  favourite: GameId | null;
  /** Games in the 7 days up to `now`. */
  week: number;
  online: number;
}

const WEEK = 7 * 24 * 3600 * 1000;

export function statsOf(h: Played[], now = Date.now()): Stats {
  const newest = [...h].sort((a, b) => b.at - a.at);
  let streak: Stats['streak'] = null;
  for (const p of newest) {
    if (!streak) streak = { won: p.won, n: 1 };
    else if (streak.won === p.won) streak.n += 1;
    else break;
  }
  let best = 0, run = 0;
  for (const p of [...newest].reverse()) { run = p.won ? run + 1 : 0; best = Math.max(best, run); }
  const played = new Map<GameId, number>();
  for (const p of h) played.set(p.game, (played.get(p.game) ?? 0) + 1);
  let favourite: GameId | null = null, most = 0;
  for (const id of GAME_IDS) { const c = played.get(id) ?? 0; if (c > most) { most = c; favourite = id; } }
  return {
    total: h.length,
    form: newest.slice(0, 10).map((p) => p.won),
    streak, bestWins: best,
    seconds: h.reduce((s, p) => s + (p.seconds ?? 0), 0),
    favourite,
    week: h.filter((p) => now - p.at < WEEK && p.at <= now).length,
    online: h.filter((p) => p.online).length,
  };
}

/** "2 h 10 min", "35 min", "<1 min": the same in every language. */
export function duration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  if (m < 1) return seconds > 0 ? '<1 min' : '0 min';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}
