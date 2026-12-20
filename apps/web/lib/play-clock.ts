/**
 * How long a game has been going, kept in the tab's session storage so a reload mid-game does not lose it. A game starts
 * the clock (`startClock`) and the profile stops it when the game is counted (`stopClock`). Nothing here is sent anywhere.
 */
import type { UsageGame } from '@lagos/engine';

export interface PlayMeta { vs?: 'bot' | 'local' | 'online'; mode?: string; players?: number }
interface Clock extends PlayMeta { at: number }
const key = (game: string): string => `lt:play:${game}`;

export function startClock(game: UsageGame, meta: PlayMeta = {}): void {
  try { window.sessionStorage.setItem(key(game), JSON.stringify({ ...meta, at: Date.now() } satisfies Clock)); } catch { /* private window: no duration */ }
}

/** Stops the clock for a game: how long it ran (whole seconds) and what it was, or nothing if no start was seen. */
export function stopClock(game: UsageGame, now = Date.now()): { seconds: number; meta: PlayMeta } | null {
  try {
    const raw = window.sessionStorage.getItem(key(game));
    window.sessionStorage.removeItem(key(game));
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<Clock>;
    if (typeof c.at !== 'number' || !(c.at > 0) || c.at > now) return null;
    const meta: PlayMeta = {};
    if (c.vs === 'bot' || c.vs === 'local' || c.vs === 'online') meta.vs = c.vs;
    if (typeof c.mode === 'string') meta.mode = c.mode;
    if (typeof c.players === 'number') meta.players = c.players;
    return { seconds: Math.round((now - c.at) / 1000), meta };
  } catch { return null; }
}
