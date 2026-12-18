import type { BotLevel } from '@lagos/engine';
import { DEFAULT_MOVE_SECONDS, MOVE_CHOICES } from './ludo-session';
import { MAX_PLAYERS, MIN_PLAYERS, SHAPES } from './whot';
import type { Card, Whot } from './whot';

/** Each seat is a person or a bot. A seat with no `bot` (an older save) is the person at the phone if it is seat 0, else a bot. */
export interface WhotSeatConfig { name: string; bot?: boolean }
export const isBot = (cfg: readonly WhotSeatConfig[], seat: number): boolean => cfg[seat]?.bot ?? seat > 0;
/** `moveSeconds`: time the person has for each move before one is played for them; 0 is no limit (absent in older saves). */
export interface WhotSession { id: number; g: Whot; cfg: WhotSeatConfig[]; level: BotLevel; moveSeconds?: number; savedAt: number }

const KEY = 'lagos-tycoon:whot';
export const BOT_LEVELS: readonly BotLevel[] = ['cautious', 'balanced', 'aggressive'];
export const DEFAULT_NAMES = ['You', 'Bisi', 'Emeka', 'Zainab', 'Tunde', 'Ngozi', 'Musa', 'Folake'];
export const defaultConfig = (you = 'You'): WhotSeatConfig[] => DEFAULT_NAMES.map((name, i) => ({ name: i === 0 ? you : name, bot: i > 0 }));

const isCard = (c: unknown): c is Card => {
  const x = c as Card | null;
  return !!x && Number.isInteger(x.id) && Number.isInteger(x.n) && (x.shape === 'whot' || SHAPES.includes(x.shape));
};

const isGame = (g: unknown): g is Whot => {
  const x = g as Whot | null;
  if (!x || !Number.isInteger(x.players) || x.players < MIN_PLAYERS || x.players > MAX_PLAYERS) return false;
  const ok = (cs: unknown) => Array.isArray(cs) && cs.every(isCard);
  // Places and rounds (Knockout, Finish order): absent in older saves, otherwise seat numbers.
  const seats = (s: unknown) => s === undefined || (Array.isArray(s) && s.every((p) => Number.isInteger(p) && p >= 0 && p < x.players));
  if (!seats(x.placed) || !seats(x.knocked) || !seats(x.quit)) return false;
  if (x.round !== undefined && !(Number.isInteger(x.round) && x.round >= 1)) return false;
  if (x.roundEnd != null && !(Number.isInteger(x.roundEnd.winner) && Number.isInteger(x.roundEnd.eliminated) && Array.isArray(x.roundEnd.totals))) return false;
  return Array.isArray(x.hands) && x.hands.length === x.players && x.hands.every(ok) && ok(x.market) && ok(x.pile) && x.pile.length > 0
    && Number.isInteger(x.turn) && x.turn >= 0 && x.turn < x.players && Number.isInteger(x.pick) && x.pick >= 0
    && (x.want === null || SHAPES.includes(x.want)) && (x.winner === null || Number.isInteger(x.winner))
    && x.hands.flat().length + x.market.length + x.pile.length === 54;
};

export function saveWhot(s: Omit<WhotSession, 'savedAt'>): void {
  try {
    // A finished game is not worth resuming.
    if (s.g.winner !== null) { window.localStorage.removeItem(KEY); return; }
    window.localStorage.setItem(KEY, JSON.stringify({ ...s, savedAt: Date.now() }));
  } catch { /* no storage: the game just is not saved */ }
}

export function loadWhot(): WhotSession | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as WhotSession;
    if (!isGame(s.g) || s.g.winner !== null || !Array.isArray(s.cfg) || s.cfg.length < s.g.players || !BOT_LEVELS.includes(s.level) || !Number.isInteger(s.id)) return null;
    s.moveSeconds = (MOVE_CHOICES as readonly unknown[]).includes(s.moveSeconds) ? s.moveSeconds : DEFAULT_MOVE_SECONDS;
    return s;
  } catch { return null; }
}

export function clearWhot(): void { try { window.localStorage.removeItem(KEY); } catch { /* ignore */ } }
