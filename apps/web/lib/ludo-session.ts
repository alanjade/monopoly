import type { BotLevel } from '@lagos/engine';
import { MODES, RULES, SEATS } from './ludo';
import type { Ludo } from './ludo';

/** `level`: this bot's own level; without it the bot plays at the game's level. */
export interface LudoSeatConfig { name: string; bot: boolean; level?: BotLevel }
/** `moveSeconds`: time a person has for each move before one is played for them; 0 is no limit (absent in older saves). */
export interface LudoSession { g: Ludo; cfg: LudoSeatConfig[]; level: BotLevel; moveSeconds?: number; savedAt: number }

const KEY = 'lagos-tycoon:ludo';
export const BOT_LEVELS: readonly BotLevel[] = ['cautious', 'balanced', 'aggressive'];
export const MOVE_CHOICES = [0, 20, 30, 45] as const;
export const DEFAULT_MOVE_SECONDS = 30;

/** The level a bot at `seat` plays at: its own, else the game's. */
export const levelOf = (cfg: LudoSeatConfig[], seat: number, fallback: BotLevel): BotLevel => cfg[seat]?.level ?? fallback;
export const DEFAULT_NAMES = ['You', 'Bisi', 'Emeka', 'Zainab'];

/** Seat 0 is a person, the rest bots, until the player changes them. */
export const defaultConfig = (you = 'You'): LudoSeatConfig[] => DEFAULT_NAMES.map((name, i) => ({ name: i === 0 ? you : name, bot: i > 0 }));

const isDie = (n: unknown): boolean => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 6;

/**
 * Games saved before the game modes were Naija games. Games saved by the first, one-die version keep their pieces and
 * turn; the player just rolls again.
 */
const upgrade = (g: unknown): unknown => {
  if (!g || typeof g !== 'object') return g;
  let x = g as Record<string, unknown>;
  if (!('left' in x)) {
    const { sixes: _old, ...rest } = x;
    x = { ...rest, dice: null, left: [], bonus: false, doubles: 0 };
  }
  return { mode: 'naija', caps: [0, 0, 0, 0], stall: 0, lifted: false, ...x };
};

const isGame = (g: unknown): g is Ludo => {
  const x = g as Ludo | null;
  if (!x || !MODES.includes(x.mode)) return false;
  const dice = RULES[x.mode].dice;
  return Array.isArray(x.pieces) && x.pieces.length === 4 && Array.isArray(x.seats) && x.seats.length >= 2 && x.seats.length <= 4
    && x.seats.every((s) => Number.isInteger(s) && s >= 0 && s < SEATS.length) && new Set(x.seats).size === x.seats.length && x.seats.includes(x.turn)
    && (x.dice === null || (Array.isArray(x.dice) && x.dice.length === dice && x.dice.every(isDie))) && Array.isArray(x.left) && x.left.length <= dice && x.left.every(isDie)
    // The hands share out exactly the colours in play.
    && Array.isArray(x.hands) && x.hands.length >= 2 && x.hands.length <= 4 && x.hands.every((h) => Array.isArray(h) && h.length > 0)
    && x.hands.flat().length === x.seats.length && new Set(x.hands.flat()).size === x.seats.length && x.hands.every((h) => h.every((s) => x.seats.includes(s)))
    && Array.isArray(x.caps) && x.caps.length === 4 && x.caps.every((n) => Number.isInteger(n) && n >= 0) && Number.isInteger(x.stall) && typeof x.lifted === 'boolean'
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
    s.moveSeconds = (MOVE_CHOICES as readonly unknown[]).includes(s.moveSeconds) ? s.moveSeconds : DEFAULT_MOVE_SECONDS;
    return s;
  } catch { return null; }
}

export function clearLudo(): void {
  try { window.localStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
