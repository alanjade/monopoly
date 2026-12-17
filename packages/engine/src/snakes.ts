import { rollDie } from './rng';

/**
 * Snakes and Ladders, 1 to 100, two to four players, one die. Everyone starts off the board (square 0).
 * Landing on the foot of a ladder climbs it; landing on a snake's head slides down it. A 6 rolls again.
 * 100 must be reached exactly: a roll that would pass it does not move.
 */
export const LAST = 100;
export const LADDERS: Readonly<Record<number, number>> = { 3: 22, 8: 30, 28: 55, 36: 44, 51: 72, 63: 83, 71: 92 };
export const SNAKES: Readonly<Record<number, number>> = { 25: 5, 47: 19, 59: 37, 68: 49, 87: 57, 94: 73, 98: 79 };

export interface Move { seat: number; die: number; from: number; to: number; kind: 'move' | 'ladder' | 'snake' | 'stay' }
/** `out` marks players who have left the game (online): their turn is skipped. Absent in games where nobody can leave. */
export interface Snakes { pos: number[]; turn: number; winner: number | null; seed: number; last: Move | null; out?: boolean[] }

/** The next player in line after `seat` who is still in the game. */
const nextIn = (out: boolean[] | undefined, seat: number, n: number): number => {
  for (let k = 1; k <= n; k++) { const s = (seat + k) % n; if (!out?.[s]) return s; }
  return seat;
};

export function newGame(players = 2, seed = 1): Snakes {
  if (!Number.isInteger(players) || players < 2 || players > 4) throw new Error('players');
  return { pos: Array.from({ length: players }, () => 0), turn: 0, winner: null, seed, last: null };
}

/** Move the player on turn by `die`. */
export function move(g: Snakes, die: number): Snakes {
  if (g.winner !== null) throw new Error('game over');
  const seat = g.turn, from = g.pos[seat]!;
  const landed = from + die > LAST ? from : from + die;
  const to = LADDERS[landed] ?? SNAKES[landed] ?? landed;
  const kind = landed === from ? 'stay' : to > landed ? 'ladder' : to < landed ? 'snake' : 'move';
  const pos = g.pos.map((p, i) => (i === seat ? to : p));
  const winner = to === LAST ? seat : null;
  const turn = winner !== null || die === 6 ? seat : nextIn(g.out, seat, pos.length);
  return { ...g, pos, turn, winner, last: { seat, die, from, to, kind } };
}

/** Roll the seeded die and move. */
export function roll(g: Snakes): Snakes {
  const [die, seed] = rollDie(g.seed);
  return move({ ...g, seed }, die);
}

/** A player leaves for good. Their counter stays where it is; they are skipped from now on. The last player left wins. */
export function resign(g: Snakes, seat: number): Snakes {
  if (g.winner !== null || !Number.isInteger(seat) || seat < 0 || seat >= g.pos.length || g.out?.[seat]) return g;
  const out = g.pos.map((_, i) => i === seat || !!g.out?.[i]);
  const left = out.flatMap((o, i) => (o ? [] : [i]));
  const winner = left.length === 1 ? left[0]! : null;
  return { ...g, out, winner, turn: winner !== null ? winner : g.turn === seat ? nextIn(out, seat, g.pos.length) : g.turn };
}
