import { PLAYER_COLORS } from '@lagos/engine';
import { addPlayed } from './history';
import { track } from './analytics';
import { stopClock } from './play-clock';

/** The player's profile, kept on this phone: name, token colour and their record. Sign-in (saving it across devices) comes later. */
/** The games that count towards a record. */
export type GameId = 'tycoon' | 'ludo' | 'whot' | 'draughts' | 'ayo' | 'snakes' | 'tictactoe';
export const GAME_IDS: readonly GameId[] = ['tycoon', 'ludo', 'whot', 'draughts', 'ayo', 'snakes', 'tictactoe'];
export interface Tally { games: number; wins: number }

export interface Profile {
  /** Token colour, one of PLAYER_COLORS. */
  color: string;
  /** When the profile was first used (ms epoch), or null for a brand new player. */
  since: number | null;
  games: number;
  wins: number;
  /** The record of each game on its own (games counted before this existed are only in the totals above). */
  by: Partial<Record<GameId, Tally>>;
  /** The newest finished games already counted, so a screen that re-renders or reloads never counts one twice. */
  recorded: string[];
}

export const NAME_MAX = 14;
const NAME_KEY = 'lagos-tycoon:player-name'; // the same key online play has always used
const KEY = 'lagos-tycoon:profile:v1';
const KEEP = 30;

const blank = (): Profile => ({ color: PLAYER_COLORS[0]!, since: null, games: 0, wins: 0, by: {}, recorded: [] });

export function loadName(): string { try { return window.localStorage.getItem(NAME_KEY) ?? ''; } catch { return ''; } }
export function saveName(n: string): void { try { window.localStorage.setItem(NAME_KEY, n.slice(0, NAME_MAX)); } catch { /* ignore */ } }

export const cleanBy = (v: unknown): Profile['by'] => {
  const by: Profile['by'] = {};
  if (!v || typeof v !== 'object') return by;
  for (const id of GAME_IDS) {
    const t = (v as Record<string, Partial<Tally> | undefined>)[id];
    const g = typeof t?.games === 'number' && Number.isFinite(t.games) && t.games > 0 ? Math.floor(t.games) : 0;
    if (g > 0) by[id] = { games: g, wins: Math.min(Math.max(0, Math.floor(Number(t?.wins) || 0)), g) };
  }
  return by;
};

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
      games, wins: Math.min(n(p.wins), games), by: cleanBy(p.by),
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
 * for the same game, from a re-render or a reload, changes nothing. `game` adds it to that game's own record too. Returns true when it was counted.
 */
export function recordGame(key: string, won: boolean, game?: GameId): boolean {
  const p = loadProfile();
  if (p.recorded.includes(key)) return false;
  p.games += 1;
  if (won) p.wins += 1;
  if (game) { const t = p.by[game] ?? { games: 0, wins: 0 }; p.by[game] = { games: t.games + 1, wins: t.wins + (won ? 1 : 0) }; }
  p.recorded.push(key);
  p.since ??= Date.now();
  store(p);
  if (game) {
    // The same moment feeds the player's own stats (kept on this phone) and, if they agreed, the anonymous usage numbers.
    const online = key.startsWith('room:');
    const ran = stopClock(game);
    addPlayed({ game, won, at: Date.now(), online, ...(ran ? { seconds: ran.seconds } : {}) });
    const vs = ran?.meta.vs ?? (online ? 'online' : undefined);
    track({ name: 'game_finish', game, result: won ? 'win' : 'loss', ...(vs ? { vs } : {}), ...(ran?.meta.mode ? { mode: ran.meta.mode } : {}), ...(ran?.meta.players ? { players: ran.meta.players } : {}), ...(ran ? { seconds: Math.min(ran.seconds, 12 * 3600) } : {}) });
  }
  return true;
}

/** Wins as a whole percentage of games, 0 with no games yet. */
export const winRate = (p: Pick<Profile, 'games' | 'wins'>): number => (p.games === 0 ? 0 : Math.round((100 * p.wins) / p.games));

/** "Dec 2026", from the profile's first day. */
export const sinceLabel = (since: number | null): string => (since === null ? '' : new Date(since).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' }));
