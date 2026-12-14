import type { BotLevel } from '@lagos/engine';
import { SEATS } from './ludo';
import type { Ludo } from './ludo';

export interface LudoSeatConfig { name: string; bot: boolean }
export interface LudoSession { g: Ludo; cfg: LudoSeatConfig[]; level: BotLevel; savedAt: number }

const KEY = 'lagos-tycoon:ludo';
export const DEFAULT_NAMES = ['You', 'Bisi', 'Emeka', 'Zainab'];

/** Seat 0 is a person, the rest bots, until the player changes them. */
export const defaultConfig = (you = 'You'): LudoSeatConfig[] => DEFAULT_NAMES.map((name, i) => ({ name: i === 0 ? you : name, bot: i > 0 }));

const isGame = (g: unknown): g is Ludo => {
  const x = g as Ludo | null;
  return !!x && Array.isArray(x.pieces) && x.pieces.length === 4 && Array.isArray(x.seats) && x.seats.length >= 2
    && x.seats.every((s) => Number.isInteger(s) && s >= 0 && s < SEATS.length) && x.seats.includes(x.turn)
    && x.seats.every((s) => Array.isArray(x.pieces[s]) && x.pieces[s]!.length === 4 && x.pieces[s]!.every((p) => Number.isInteger(p) && p >= -1 && p <= 56));
};

export function saveLudo(s: Omit<LudoSession, 'savedAt'>): void {
  try {
    // A finished game is not worth resuming.
    if (s.g.winner !== null) { window.localStorage.removeItem(KEY); return; }
    window.localStorage.setItem(KEY, JSON.stringify({ ...s, savedAt: Date.now() }));
  } catch { /* no storage: the game just is not saved */ }
}

export function loadLudo(): LudoSession | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as LudoSession;
    if (!isGame(s.g) || s.g.winner !== null || !Array.isArray(s.cfg) || s.cfg.length !== 4) return null;
    if (!s.cfg.every((c) => typeof c.name === 'string' && typeof c.bot === 'boolean')) return null;
    return s;
  } catch { return null; }
}

export function clearLudo(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
