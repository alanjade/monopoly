import { PLAYER_COLORS } from '@lagos/engine';

/** The player's profile, kept on this phone: name, token colour and their record. Sign-in (saving it across devices) comes later. */
export interface Profile {
  /** Token colour, one of PLAYER_COLORS. */
  color: string;
  /** When the profile was first used (ms epoch), or null for a brand new player. */
  since: number | null;
  games: number;
  wins: number;
  /** The newest finished games already counted, so a screen that re-renders or reloads never counts one twice. */
  recorded: string[];
}

export const NAME_MAX = 14;
const NAME_KEY = 'lagos-tycoon:player-name'; // the same key online play has always used
const KEY = 'lagos-tycoon:profile:v1';
const KEEP = 30;

const blank = (): Profile => ({ color: PLAYER_COLORS[0]!, since: null, games: 0, wins: 0, recorded: [] });

export function loadName(): string { try { return window.localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } }
export function saveName(n: string): void { try { window.localStorage.setItem(NAME_KEY, n.slice(0, NAME_MAX)); } catch { /* ignore */ } }

export function loadProfile(): Profile {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return blank();
    const p = JSON.parse(raw) as Partial<Profile>;
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
    const games = n(p.games);
    return {
      color: PLAYER_COLORS.includes(p.color as string) ? (p.color as string) : PLAYER_COLORS[0]!,
      since: typeof p.since === 'number' && p.since > 0 ? p.since : null,
      games, wins: Math.min(n(p.wins), games),
      recorded: Array.isArray(p.recorded) ? p.recorded.filter((k): k is string => typeof k === 'string').slice(-KEEP) : [],
    };
  } catch { return blank(); }
}

/** Replace the saved record (used when signing in brings a bigger one down from the cloud). */
export function replaceProfile(p: Profile): void { store(p); }

function store(p: Profile): void {
  try { window.localStorage.setItem(KEY, JSON.stringify({ ...p, recorded: p.recorded.slice(-KEEP) })); } catch { /* private mode: the profile lasts until the page closes */ }
}

export function saveColor(color: string): Profile {
  const p = loadProfile();
  if (PLAYER_COLORS.includes(color)) p.color = color;
  p.since ??= Date.now();
  store(p);
  return p;
}

/**
 * Count a finished game once. `key` names the game (a saved session id, or the room code), so calling this again
 * for the same game, from a re-render or a reload, changes nothing. Returns true when it was counted.
 */
export function recordGame(key: string, won: boolean): boolean {
  const p = loadProfile();
  if (p.recorded.includes(key)) return false;
  p.games += 1;
  if (won) p.wins += 1;
  p.recorded.push(key);
  p.since ??= Date.now();
  store(p);
  return true;
}

/** A fresh name for one game, for `recordGame`. Make one when a game starts, not when a screen renders. */
export const gameId = (): string => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Wins as a whole percentage of games, 0 with no games yet. */
export const winRate = (p: Pick<Profile, 'games' | 'wins'>): number => (p.games === 0 ? 0 : Math.round((100 * p.wins) / p.games));

/** "Dec 2026", from the profile's first day. */
export const sinceLabel = (since: number | null): string => (since === null ? '' : new Date(since).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }));
