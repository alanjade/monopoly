import type { BotLevel } from '@lagos/engine';
import { SEATS } from './ludo';
import type { Ludo } from './ludo';

/** `level`: this bot's own level; without it the bot plays at the game's level. */
export interface LudoSeatConfig { name: string; bot: boolean; level?: BotLevel }
export interface LudoSession { g: Ludo; cfg: LudoSeatConfig[]; level: BotLevel; savedAt: number }

const KEY = 'lagos-tycoon:ludo';
export const BOT_LEVELS: readonly BotLevel[] = ['cautious', 'balanced', 'aggressive'];

/** The level a bot at `seat` plays at: its own, else the game's. */
export const levelOf = (cfg: LudoSeatConfig[], seat: number, fallback: BotLevel): BotLevel => cfg[seat]?.level ?? fallback;
export const DEFAULT_NAMES = ['You', 'Bisi', 'Emeka', 'Zainab'];

/** Seat 0 is a person, the rest bots, until the player changes them. */
export const defaultConfig = (you = 'You'): LudoSeatConfig[] => DEFAULT_NAMES.map((name, i) => ({ name: i === 0 ? you : name, bot: i > 0 }));

const isDie = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 6;

/** Games saved by the one-die version keep their pieces and turn; the player just rolls again. */
const upgrade = (g: unknown): unknown => {
  if (!g || typeof g !== 'object' || 'left' in g) return g;
  const { sixes: _old, ...rest } = g as Record<string, unknown>;
  return { ...rest, dice: null, left: [], bonus: false, doubles: 0 };
};

const isGame = (g: unknown): g is Ludo => {
  const x = g as Ludo | null;
  return !!x && Array.isArray(x.pieces) && x.pieces.length === 4 && Array.isArray(x.seats) && x.seats.length >= 2
    && x.seats.every((s) => Number.isInteger(s) && s >= 0 && s < SEATS.length) && x.seats.includes(x.turn)
    && (x.dice === null || (Array.isArray(x.dice) && x.dice.length === 2 && x.dice.every(isDie))) && Array.isArray(x.left) && x.left.length <= 2 && x.left.every(isDie)
    && x.seats.length === 4 && Array.isArray(x.hands) && (x.hands.length === 2 || x.hands.length === 4) && x.hands.flat().length === 4 && new Set(x.hands.flat()).size === 4 && x.hands.every((h) => h.includes(h[0]!) && h.every((s) => x.seats.includes(s)))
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
    s.g = upgrade(s.g) as Ludo;
    if (s.g && !s.g.hands && s.g.seats?.length === 4) s.g.hands = [[0], [1], [2], [3]];
    if (!isGame(s.g) || s.g.winner !== null || !Array.isArray(s.cfg) || s.cfg.length !== 4) return null;
    if (!s.cfg.every((c) => typeof c.name === 'string' && typeof c.bot === 'boolean' && (c.level === undefined || BOT_LEVELS.includes(c.level)))) return null;
    return s;
  } catch { return null; }
}

export function clearLudo(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
