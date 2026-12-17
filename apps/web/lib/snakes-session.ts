import { snakes } from '@lagos/engine';

export interface SnakesSeat { name: string; bot: boolean }
export interface SnakesSession { id: number; g: snakes.Snakes; seats: SnakesSeat[] }

const KEY = 'lagos-tycoon:snakes';
export const defaultSeats = (): SnakesSeat[] => ['You', 'Bisi', 'Emeka', 'Zainab'].map((name, i) => ({ name, bot: i > 0 }));

export function saveSnakes(s: SnakesSession): void {
  try {
    if (s.g.winner !== null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* no storage: the game just is not saved */ }
}

export function loadSnakes(): SnakesSession | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as SnakesSession | null;
    const n = s?.g?.pos?.length ?? 0;
    const square = (p: unknown) => Number.isInteger(p) && (p as number) >= 0 && (p as number) < snakes.LAST;
    if (!s || n < 2 || n > 4 || !s.g.pos.every(square) || !Number.isInteger(s.g.turn) || s.g.turn < 0 || s.g.turn >= n
      || s.g.winner !== null || !Number.isInteger(s.id) || !Array.isArray(s.seats) || s.seats.length < n) return null;
    return s;
  } catch { return null; }
}
