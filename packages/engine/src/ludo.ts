import { rollDie } from './rng';
import type { BotLevel } from './bots';

/**
 * Ludo: board geometry, rules and bots. Pure functions, no clocks and no randomness except a seeded generator,
 * so a room server can run a game and every client sees the same thing.
 *
 * Board: 15 x 15 cells, a cross of three-wide arms around a 3 x 3 centre, a 6 x 6 yard in each corner.
 * A piece's position `pos` is: -1 in the yard, 0..50 on the shared track (0 is its own start cell),
 * 51..55 on its own home column, 56 home. The track has 52 cells and runs clockwise; every colour skips
 * the one cell in front of its start and turns into its home column instead.
 */
export type Cell = readonly [col: number, row: number];

/** The 52 shared track cells in clockwise order. */
export const TRACK: readonly Cell[] = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0], [8, 0],
  [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7], [14, 8],
  [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14], [6, 14],
  [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7], [0, 6],
];

export interface Seat {
  /** Index of this seat's start cell on the track. */
  start: number;
  /** Top-left cell of this seat's yard. */
  yard: Cell;
  /** The five home-column cells, outermost first. */
  column: readonly Cell[];
  color: string;
  name: string;
}

/** Seats run clockwise from the bottom-left yard, which is where a phone player usually sits. */
export const SEATS: readonly Seat[] = [
  { start: 39, yard: [0, 9], column: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]], color: '#0B6B3A', name: 'green' },
  { start: 0, yard: [0, 0], column: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]], color: '#F2C230', name: 'gold' },
  { start: 13, yard: [9, 0], column: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]], color: '#C8442F', name: 'red' },
  { start: 26, yard: [9, 9], column: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]], color: '#1F6FA8', name: 'blue' },
];

export const YARD = -1;
export const LAST_TRACK = 50;
export const HOME = 56;
/** Yard slots as offsets from the yard's top-left cell, in cell units (the centre of each parked piece). */
export const YARD_SLOTS: readonly (readonly [number, number])[] = [[2, 2], [4, 2], [2, 4], [4, 4]];
/** Safe cells: every start cell and the star cell eight steps after it. They cannot be captured on. */
export const SAFE: ReadonlySet<number> = new Set(SEATS.flatMap((s) => [s.start, (s.start + 8) % 52]));

/** Centre of the cell a piece stands on, in cell units; yard and home pieces get a parking spot. */
export function pieceSpot(seat: number, piece: number, pos: number): readonly [number, number] {
  const s = SEATS[seat]!;
  if (pos === YARD) return [s.yard[0] + YARD_SLOTS[piece]![0], s.yard[1] + YARD_SLOTS[piece]![1]];
  if (pos === HOME) {
    // Four little parking spots inside the seat's own triangle of the centre.
    const off = [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]][piece]!;
    const dir = [[0, 1], [-1, 0], [0, -1], [1, 0]][seat]!; // towards the seat's own side of the centre
    return [7.5 + dir[0]! * 0.7 + off[0]! * 0.7, 7.5 + dir[1]! * 0.7 + off[1]! * 0.7];
  }
  const cell = pos <= LAST_TRACK ? TRACK[(s.start + pos) % 52]! : s.column[pos - LAST_TRACK - 1]!;
  return [cell[0] + 0.5, cell[1] + 0.5];
}

/** The track cell a piece is on, or null in the yard, on its home column or home. */
export const trackIndex = (seat: number, pos: number): number | null => (pos >= 0 && pos <= LAST_TRACK ? (SEATS[seat]!.start + pos) % 52 : null);

export interface Ludo {
  /** pieces[seat][piece] = pos */
  pieces: number[][];
  /** The colours in play. */
  seats: number[];
  /** The colours each player owns, in turn order. A player is known by the first of them. */
  hands: number[][];
  /** The first colour of the player to move. */
  turn: number;
  /** The two dice on the table; null until the player rolls. */
  dice: [number, number] | null;
  /** Values from `dice` not yet used. Each die is one move. */
  left: number[];
  /** The player rolls again once these dice are finished with. */
  bonus: boolean;
  /** Double sixes rolled in a row. */
  doubles: number;
  winner: number | null;
  /** Seed of the dice generator (see `rollRandom`). */
  rng: number;
  /** What just happened, for the message line and sounds. */
  event: { kind: 'none' | 'noMove' | 'six' | 'capture' | 'home' | 'win'; seat: number; other?: number };
}

/** One use of one die. */
export interface Step { seat: number; piece: number; die: number }

/** Four colours shared equally: one each for four players, two opposite colours each for two. */
export const HANDS: Record<2 | 4, readonly (readonly number[])[]> = { 2: [[0, 2], [1, 3]], 4: [[0], [1], [2], [3]] };

export function newGame(players = 4, seed = 1): Ludo {
  const hands = HANDS[players === 2 ? 2 : 4].map((h) => [...h]);
  return {
    pieces: SEATS.map(() => [YARD, YARD, YARD, YARD]),
    seats: SEATS.map((_, s) => s), hands, turn: hands[0]![0]!, dice: null, left: [], bonus: false, doubles: 0, winner: null, rng: seed | 0, event: { kind: 'none', seat: hands[0]![0]! },
  };
}

/** All the colours belonging to whoever owns `seat`. */
export const handOf = (g: Ludo, seat: number): number[] => g.hands.find((h) => h.includes(seat))!;

const fits = (pos: number, die: number): boolean => (pos === HOME ? false : pos === YARD ? die === 6 : pos + die <= HOME);

/** Move one of the player's pieces by one die, capturing if it lands on a lone opponent. No turn logic. */
function advance(g: Ludo, { seat, piece, die }: Step): { pieces: number[][]; event: Ludo['event'] } {
  const pieces = g.pieces.map((r) => r.slice());
  const from = pieces[seat]![piece]!;
  const to = from === YARD ? 0 : from + die;
  pieces[seat]![piece] = to;
  const mine = handOf(g, seat);
  const me = mine[0]!;

  let event: Ludo['event'] = { kind: 'none', seat: me };
  const idx = trackIndex(seat, to);
  if (idx !== null && !SAFE.has(idx)) {
    for (const s of g.seats) {
      if (mine.includes(s)) continue;
      const hit = pieces[s]!.map((p, i) => (trackIndex(s, p) === idx ? i : -1)).filter((i) => i >= 0);
      // Two pieces of one colour on a cell protect each other: only a lone piece is captured.
      if (hit.length === 1) { pieces[s]![hit[0]!] = YARD; event = { kind: 'capture', seat: me, other: handOf(g, s)[0]! }; }
    }
  }
  if (to === HOME) event = { kind: 'home', seat: me };
  return { pieces, event };
}

const finished = (g: Ludo, pieces: number[][]): boolean => handOf(g, g.turn).every((s) => pieces[s]!.every((p) => p === HOME));
const without = (dice: number[], die: number): number[] => { const i = dice.indexOf(die); return dice.filter((_, n) => n !== i); };

/** Every way to use one of the unused dice, ignoring whether it wastes the other. */
function singles(g: Ludo): Step[] {
  return [...new Set(g.left)].flatMap((die) => handOf(g, g.turn).flatMap((seat) => g.pieces[seat]!.flatMap((pos, piece) => (fits(pos, die) ? [{ seat, piece, die }] : []))));
}

/** The most dice that can still be used from here. Winning counts as using them all. */
function usable(g: Ludo): number {
  let best = 0;
  for (const step of singles(g)) {
    const { pieces } = advance(g, step);
    if (finished(g, pieces)) return g.left.length;
    best = Math.max(best, 1 + usable({ ...g, pieces, left: without(g.left, step.die) }));
    if (best === g.left.length) break;
  }
  return best;
}

/** The legal (colour, piece, die) choices. A player must use as many dice as the board allows. */
export function options(g: Ludo): Step[] {
  if (g.dice === null || g.winner !== null || g.doubles >= 3) return [];
  const most = usable(g);
  return singles(g).filter((step) => {
    const { pieces } = advance(g, step);
    return finished(g, pieces) || 1 + usable({ ...g, pieces, left: without(g.left, step.die) }) === most;
  });
}

/** Pieces that may move now, with one particular die or with any. */
export function movable(g: Ludo, die?: number): { seat: number; piece: number }[] {
  const found = new Map<string, { seat: number; piece: number }>();
  for (const o of options(g)) if (die === undefined || o.die === die) found.set(`${o.seat}-${o.piece}`, { seat: o.seat, piece: o.piece });
  return [...found.values()];
}

const nextSeat = (g: Ludo): number => g.hands[(g.hands.indexOf(handOf(g, g.turn)) + 1) % g.hands.length]![0]!;

/** Put two dice on the table. With nothing to move, or a third double six, `pass` ends the roll. */
export function roll(g: Ludo, a: number, b: number): Ludo {
  if (g.dice !== null || g.winner !== null) return g;
  const double = a === 6 && b === 6;
  const doubles = double ? g.doubles + 1 : 0;
  const next: Ludo = { ...g, dice: [a, b], left: [a, b], doubles, bonus: double && doubles < 3, event: { kind: double ? 'six' : 'none', seat: g.turn } };
  return options(next).length === 0 ? { ...next, event: { kind: 'noMove', seat: g.turn } } : next;
}

/** Roll with the game's own seeded generator. */
export function rollRandom(g: Ludo): Ludo {
  const [a, r1] = rollDie(g.rng);
  const [b, rng] = rollDie(r1);
  return { ...roll(g, a, b), rng };
}

/** True when what is left of the roll cannot be used: the screen shows it for a moment, then calls `pass`. */
export const stuck = (g: Ludo): boolean => g.dice !== null && g.winner === null && options(g).length === 0;

/** Clear the dice. The same player rolls again if a bonus is owed, otherwise the turn moves on. */
export function pass(g: Ludo): Ludo {
  const turn = g.bonus ? g.turn : nextSeat(g);
  return { ...g, dice: null, left: [], bonus: false, doubles: g.bonus ? g.doubles : 0, turn, event: { kind: g.bonus && g.doubles > 0 ? 'six' : 'none', seat: turn } };
}

/** Use one die on one piece. A capture or reaching home earns another roll after both dice. */
export function move(g: Ludo, { seat, piece, die }: Step): Ludo {
  if (!options(g).some((o) => o.seat === seat && o.piece === piece && o.die === die)) return g;
  const { pieces, event } = advance(g, { seat, piece, die });
  if (finished(g, pieces)) return { ...g, pieces, dice: null, left: [], bonus: false, doubles: 0, winner: g.turn, event: { kind: 'win', seat: g.turn } };
  const left = without(g.left, die);
  const bonus = g.bonus || event.kind === 'capture' || event.kind === 'home';
  const next: Ludo = { ...g, pieces, left, bonus, event };
  if (left.length > 0) return next;
  const after = pass(next);
  // Keep the capture or home message on screen; otherwise announce a double six.
  return { ...after, event: event.kind === 'none' ? after.event : event };
}

/** Could an opponent reach this track cell with their next roll (up to both dice on one piece)? */
function threatened(g: Ludo, idx: number): number {
  if (SAFE.has(idx)) return 0;
  let risk = 0;
  for (const s of g.seats) {
    if (handOf(g, g.turn).includes(s)) continue;
    for (const p of g.pieces[s]!) {
      const j = trackIndex(s, p);
      if (j === null) continue;
      const gap = (idx - j + 52) % 52;
      if (gap >= 1 && gap <= 12) risk = Math.max(risk, gap <= 6 ? 1 : 0.4);
    }
  }
  return risk;
}

const BOT_WEIGHTS: Record<BotLevel, { home: number; capture: number; exit: number; safe: number; danger: number; lead: number }> = {
  cautious:   { home: 1000, capture: 400, exit: 200, safe: 40, danger: 90, lead: 0.3 },
  balanced:   { home: 1000, capture: 500, exit: 300, safe: 20, danger: 30, lead: 1 },
  aggressive: { home: 1000, capture: 800, exit: 450, safe: 0,  danger: 0,  lead: 1.4 },
};

/**
 * The die and piece a bot uses next. It plays out every way of using both dice and takes the first step of
 * the best result, so it can bring a piece out and run it, or capture with the sum of the two.
 */
export function botPick(g: Ludo, level: BotLevel = 'balanced'): Step {
  const w = BOT_WEIGHTS[level];
  const mine = handOf(g, g.turn);
  const yards = (pieces: number[][]) => g.seats.reduce((n, s) => (mine.includes(s) ? n : n + pieces[s]!.filter((p) => p === YARD).length), 0);
  const before = yards(g.pieces);
  const value = (end: Ludo): number => {
    if (finished(g, end.pieces)) return Infinity;
    return mine.flatMap((seat) => end.pieces[seat]!.map((pos) => [seat, pos] as const)).reduce((sum, [seat, pos]) => {
      if (pos === YARD) return sum;
      if (pos === HOME) return sum + w.home;
      const idx = trackIndex(seat, pos);
      const cover = idx === null || SAFE.has(idx) ? w.safe : -w.danger * threatened(end, idx);
      return sum + w.exit + pos + (w.lead * pos * pos) / HOME + cover;
    }, (yards(end.pieces) - before) * w.capture);
  };
  const best = (state: Ludo): number => {
    const next = options(state);
    if (next.length === 0) return value(state);
    return Math.max(...next.map((s) => best({ ...state, ...advance(state, s), left: without(state.left, s.die) })));
  };
  const scored = options(g).map((s) => ({ s, v: best({ ...g, ...advance(g, s), left: without(g.left, s.die) }) }));
  return scored.reduce((top, x) => (x.v > top.v ? x : top), scored[0]!).s;
}
