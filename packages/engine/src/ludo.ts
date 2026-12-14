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
  /** The seats in play, in turn order. */
  seats: number[];
  turn: number;
  /** The die on the table; null until the player rolls. */
  dice: number | null;
  /** Sixes in a row this turn. */
  sixes: number;
  winner: number | null;
  /** Seed of the dice generator (see `rollRandom`). */
  rng: number;
  /** What just happened, for the message line and sounds. */
  event: { kind: 'none' | 'noMove' | 'six' | 'capture' | 'home' | 'win'; seat: number; other?: number };
}

/** Seats used for 2, 3 and 4 players: opposite corners first so two players face each other. */
export const SEAT_SETS: Record<number, readonly number[]> = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

export function newGame(players = 4, seed = 1): Ludo {
  const seats = SEAT_SETS[players] ?? SEAT_SETS[4]!;
  return {
    pieces: SEATS.map((_, s) => (seats.includes(s) ? [YARD, YARD, YARD, YARD] : [])),
    seats: [...seats], turn: seats[0]!, dice: null, sixes: 0, winner: null, rng: seed | 0, event: { kind: 'none', seat: seats[0]! },
  };
}

/** Pieces the player to move may move with the die on the table. */
export function movable(g: Ludo): number[] {
  if (g.dice === null || g.winner !== null) return [];
  const d = g.dice;
  return g.pieces[g.turn]!.flatMap((pos, i) => {
    if (pos === HOME) return [];
    if (pos === YARD) return d === 6 ? [i] : [];
    return pos + d <= HOME ? [i] : [];
  });
}

const nextSeat = (g: Ludo): number => {
  return g.seats[(g.seats.indexOf(g.turn) + 1) % g.seats.length]!;
};

/** Put a die value on the table. With nothing to move, or a third six, the turn is passed by `pass`. */
export function roll(g: Ludo, value: number): Ludo {
  if (g.dice !== null || g.winner !== null) return g;
  const sixes = value === 6 ? g.sixes + 1 : 0;
  const next: Ludo = { ...g, dice: value, sixes, event: { kind: value === 6 ? 'six' : 'none', seat: g.turn } };
  if (sixes >= 3 || movable(next).length === 0) return { ...next, event: { kind: 'noMove', seat: g.turn } };
  return next;
}

/** Roll with the game's own seeded generator. */
export function rollRandom(g: Ludo): Ludo {
  const [v, rng] = rollDie(g.rng);
  return { ...roll(g, v), rng };
}

/** True when the die on the table cannot be used: the screen shows it for a moment, then calls `pass`. */
export const stuck = (g: Ludo): boolean => g.dice !== null && g.winner === null && (g.sixes >= 3 || movable(g).length === 0);

export function pass(g: Ludo): Ludo {
  return { ...g, dice: null, sixes: 0, turn: nextSeat(g), event: { kind: 'none', seat: nextSeat(g) } };
}

/** Move one piece by the die on the table. A six, or a capture, earns another roll. */
export function move(g: Ludo, piece: number): Ludo {
  if (!movable(g).includes(piece)) return g;
  const d = g.dice!;
  const seat = g.turn;
  const pieces = g.pieces.map((r) => r.slice());
  const from = pieces[seat]![piece]!;
  const to = from === YARD ? 0 : from + d;
  pieces[seat]![piece] = to;

  let event: Ludo['event'] = { kind: d === 6 ? 'six' : 'none', seat };
  const idx = trackIndex(seat, to);
  if (idx !== null && !SAFE.has(idx)) {
    for (const s of g.seats) {
      if (s === seat) continue;
      const hit = pieces[s]!.map((p, i) => (trackIndex(s, p) === idx ? i : -1)).filter((i) => i >= 0);
      // Two pieces of one colour on a cell protect each other: only a lone piece is captured.
      if (hit.length === 1) { pieces[s]![hit[0]!] = YARD; event = { kind: 'capture', seat, other: s }; }
    }
  }
  if (to === HOME) event = { kind: 'home', seat };
  const won = pieces[seat]!.every((p) => p === HOME);
  if (won) return { ...g, pieces, dice: null, sixes: 0, winner: seat, event: { kind: 'win', seat } };
  const again = d === 6 || event.kind === 'capture' || event.kind === 'home';
  return { ...g, pieces, dice: null, sixes: again ? g.sixes : 0, turn: again ? seat : nextSeat({ ...g, pieces }), event };
}

/** Is an opponent piece one to six cells behind this track cell, so it could be captured next turn? */
function threatened(g: Ludo, seat: number, idx: number): boolean {
  if (SAFE.has(idx)) return false;
  return g.seats.some((s) => s !== seat && g.pieces[s]!.some((p) => {
    const j = trackIndex(s, p);
    return j !== null && ((idx - j + 52) % 52) >= 1 && ((idx - j + 52) % 52) <= 6;
  }));
}

const BOT_WEIGHTS: Record<BotLevel, { home: number; capture: number; exit: number; safe: number; danger: number; escape: number; lead: number }> = {
  cautious:   { home: 1000, capture: 400, exit: 200, safe: 40, danger: 90, escape: 70, lead: 0.3 },
  balanced:   { home: 1000, capture: 500, exit: 300, safe: 20, danger: 25, escape: 20, lead: 1 },
  aggressive: { home: 1000, capture: 800, exit: 450, safe: 0,  danger: 0,  escape: 0,  lead: 1.4 },
};

/**
 * Which piece a bot moves with the die on the table. All levels finish a piece when they can; they differ in
 * how much they value captures, leaving the yard, safe cells, and staying out of reach of opponents.
 */
export function botPick(g: Ludo, level: BotLevel = 'balanced'): number {
  const options = movable(g);
  const w = BOT_WEIGHTS[level];
  const seat = g.turn;
  const score = (i: number) => {
    const pos = g.pieces[seat]![i]!;
    const to = pos === YARD ? 0 : pos + g.dice!;
    if (to === HOME) return w.home;
    const idx = trackIndex(seat, to);
    const here = trackIndex(seat, pos);
    const captures = idx !== null && !SAFE.has(idx) && g.seats.some((s) => s !== seat && g.pieces[s]!.filter((p) => trackIndex(s, p) === idx).length === 1);
    let v = to * w.lead;
    if (captures) v += w.capture;
    if (pos === YARD) v += w.exit;
    if (idx !== null && SAFE.has(idx)) v += w.safe;
    if (idx !== null && threatened(g, seat, idx)) v -= w.danger;
    if (here !== null && threatened(g, seat, here)) v += w.escape;
    return v;
  };
  return options.reduce((best, i) => (score(i) > score(best) ? i : best), options[0]!);
}
