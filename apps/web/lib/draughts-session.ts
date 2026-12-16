import { LEVELS, SIZE } from './draughts';
import type { Draughts, Level, Side } from './draughts';

/**
 * `vs`: a bot or a second person on this phone. `you`: the side the person plays against the bot (side 0 moves first).
 * `names`: one per side.
 */
export interface DraughtsSetup { vs: 'bot' | 'two'; you: Side; names: [string, string]; level: Level; /** Kings fly: they move and capture along a whole diagonal. */ flying: boolean; /** Men may also jump backwards. */ backward: boolean; /** A turn must take the most pieces it can. */ majority: boolean }
/** `undo`: the game as it stood before each of the player's turns against the bot, newest last. */
export interface DraughtsSession { g: Draughts; setup: DraughtsSetup; undo: Draughts[]; savedAt: number }

export const UNDO_MAX = 20;

const KEY = 'lagos-tycoon:draughts';

export const defaultSetup = (you = 'You'): DraughtsSetup => ({ vs: 'bot', you: 0, names: [you, 'Bisi'], level: 'medium', flying: true, backward: false, majority: false });

const isSide = (n: unknown): n is Side => n === 0 || n === 1;

const isGame = (g: unknown): g is Draughts => {
  const x = g as Draughts | null;
  if (!x || !Array.isArray(x.board) || x.board.length !== SIZE * SIZE || !isSide(x.turn)) return false;
  const ids = new Set<number>();
  for (const [i, p] of x.board.entries()) {
    if (p === null) continue;
    if (!p || !Number.isInteger(p.id) || !isSide(p.side) || typeof p.king !== 'boolean' || ids.has(p.id)) return false;
    // Pieces only ever stand on dark squares.
    if ((Math.floor(i / SIZE) + (i % SIZE)) % 2 !== 1) return false;
    ids.add(p.id);
  }
  return ids.size > 0 && (x.chain === null || (Number.isInteger(x.chain) && x.board[x.chain as number]?.side === x.turn))
    && (x.winner === null || isSide(x.winner)) && (x.flying === undefined || typeof x.flying === 'boolean') && (x.backward === undefined || typeof x.backward === 'boolean') && (x.majority === undefined || typeof x.majority === 'boolean') && typeof x.draw === 'boolean' && Number.isInteger(x.quiet) && Array.isArray(x.last) && Number.isInteger(x.turns);
};

export function saveDraughts(s: Omit<DraughtsSession, 'savedAt'>): void {
  try {
    // A finished game is not worth resuming.
    if (s.g.winner !== null || s.g.draw) { window.localStorage.removeItem(KEY); return; }
    window.localStorage.setItem(KEY, JSON.stringify({ ...s, savedAt: Date.now() }));
  } catch { /* no storage: the game just is not saved */ }
}

export function loadDraughts(): DraughtsSession | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as DraughtsSession;
    if (!isGame(s.g) || s.g.winner !== null || s.g.draw) return null;
    const u = s.setup;
    if (u && typeof u.flying !== 'boolean') u.flying = true; // saved before the option: new games get the default
    if (u && typeof u.backward !== 'boolean') u.backward = false;
    if (u && typeof u.majority !== 'boolean') u.majority = false;
    if (!u || (u.vs !== 'bot' && u.vs !== 'two') || !isSide(u.you) || !LEVELS.includes(u.level)
      || !Array.isArray(u.names) || u.names.length !== 2 || !u.names.every((n) => typeof n === 'string')) return null;
    s.undo = Array.isArray(s.undo) ? s.undo.filter(isGame).slice(-UNDO_MAX) : [];
    return s;
  } catch { return null; }
}

export function clearDraughts(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
