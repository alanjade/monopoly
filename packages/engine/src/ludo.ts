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
/** The cells that are safe in modes with safe cells (see `isSafe`). */
export const SAFE: ReadonlySet<number> = new Set(SEATS.flatMap((s) => [s.start, (s.start + 8) % 52]));

/** Is this track cell safe for a piece in this mode? Never in Naija. */
export const isSafe = (mode: Mode, idx: number): boolean => RULES[mode].safeCells && SAFE.has(idx);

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

/**
 * The three ways to play. They share the board, the safe cells and the capture rule (landing on a lone opponent sends it
 * back to its yard); they differ in the dice, the number of pieces, what wins, and what earns another roll.
 *
 *  - naija: two dice, each die is one move. A 6 on either die brings a piece out. A piece that captures goes straight
 *    home, and the piece it captured goes back to its house. All pieces home wins. Another roll only
 *    on a double six. Two players hold two colours each (8 pieces); three or four players hold one colour (4 pieces).
 *  - flex: one die. A 6 brings a piece out. All 4 pieces home wins. Another roll on a 6, on a capture and when a piece reaches home.
 *  - fasttrack: one die. Each colour starts with two pieces out; a 6 brings another out. The first piece home wins. Another roll on a 6 and on a capture.
 *    Until a player has captured an opponent's piece, their pieces cannot pass the barrier in front of the home column.
 */
export type Mode = 'naija' | 'flex' | 'fasttrack';
export const MODES: readonly Mode[] = ['naija', 'flex', 'fasttrack'];

export interface ModeRules {
  /** Dice rolled each turn. Each die is one move. */
  dice: 1 | 2;
  /** One piece home wins, instead of all of them. */
  oneHome: boolean;
  /** Another roll after a capture / after a piece reaches home (a six always has its own rule, see `roll`). */
  again: { capture: boolean; home: boolean };
  /** Pieces of each colour that start the game already out, standing together on the start cell. */
  startOut: number;
  /** Pieces cannot enter the home column until their player has captured. */
  barrier: boolean;
  /** With two players each holds two colours (8 pieces). */
  pairColours: boolean;
  /** The start cells and the starred cells are safe: a piece standing on one cannot be captured. Naija has none. */
  safeCells: boolean;
  /** A piece that captures goes straight home, and the piece it captured goes back to its house. */
  captureGoesHome: boolean;
}

export const RULES: Record<Mode, ModeRules> = {
  naija:     { dice: 2, oneHome: false, again: { capture: false, home: false }, startOut: 0, barrier: false, pairColours: true,  safeCells: false, captureGoesHome: true  },
  flex:      { dice: 1, oneHome: false, again: { capture: true,  home: true  }, startOut: 0, barrier: false, pairColours: false, safeCells: true,  captureGoesHome: false },
  fasttrack: { dice: 1, oneHome: true,  again: { capture: true,  home: false }, startOut: 2, barrier: true,  pairColours: false, safeCells: true,  captureGoesHome: false },
};

/**
 * If this many rolls in a row cannot move because pieces wait at the barrier, nobody can ever capture:
 * the barrier lifts for everyone so the game cannot stall for good.
 */
export const STALL_LIMIT = 30;

export interface Ludo {
  /** How this game is played. */
  mode: Mode;
  /** pieces[seat][piece] = pos */
  pieces: number[][];
  /** The colours in play. */
  seats: number[];
  /** The colours each player owns, in turn order. A player is known by the first of them. */
  hands: number[][];
  /** The first colour of the player to move. */
  turn: number;
  /** The dice on the table (one or two, by mode); null until the player rolls. */
  dice: number[] | null;
  /** Values from `dice` not yet used. Each die is one move. */
  left: number[];
  /** The player rolls again once these dice are finished with. */
  bonus: boolean;
  /** Sixes rolled in a row: double sixes with two dice, single sixes with one. */
  doubles: number;
  /** Opponent pieces each colour has captured (counted on the first colour of a hand). Fasttrack's barrier opens at 1. */
  caps: number[];
  /** Rolls in a row that nobody could use while a piece waited at the barrier. */
  stall: number;
  /** The barrier has been lifted for everyone (see STALL_LIMIT). */
  lifted: boolean;
  winner: number | null;
  /** Seed of the dice generator (see `rollRandom`). */
  rng: number;
  /** What just happened, for the message line and sounds. */
  event: { kind: 'none' | 'noMove' | 'six' | 'capture' | 'home' | 'win'; seat: number; other?: number };
}

/** One use of one die. */
export interface Step { seat: number; piece: number; die: number }

/** Naija's hands: one colour each for three or four players, two opposite colours each for two. */
export const HANDS: Record<2 | 3 | 4, readonly (readonly number[])[]> = { 2: [[0, 2], [1, 3]], 3: [[0], [1], [2]], 4: [[0], [1], [2], [3]] };

/** Who plays which colours: opposite colours for two players, a colour each for three or four. */
export function handsFor(mode: Mode, players: number): number[][] {
  if (players >= 4) return HANDS[4].map((h) => [...h]);
  if (players === 3) return HANDS[3].map((h) => [...h]);
  return RULES[mode].pairColours ? HANDS[2].map((h) => [...h]) : [[0], [2]];
}

export function newGame(players = 4, seed = 1, mode: Mode = 'naija'): Ludo {
  const hands = handsFor(mode, players);
  return {
    mode,
    pieces: SEATS.map((_, s) => [0, 1, 2, 3].map((i) => (i < RULES[mode].startOut && hands.flat().includes(s) ? 0 : YARD))),
    seats: hands.flat().sort((a, b) => a - b), hands, turn: hands[0]![0]!, dice: null, left: [], bonus: false, doubles: 0,
    caps: [0, 0, 0, 0], stall: 0, lifted: false, winner: null, rng: seed | 0, event: { kind: 'none', seat: hands[0]![0]! },
  };
}

/** All the colours belonging to whoever owns `seat`. */
export const handOf = (g: Ludo, seat: number): number[] => g.hands.find((h) => h.includes(seat))!;

/** Fasttrack: this colour's player has captured nothing yet, so the way into the home column is shut. */
export const barred = (g: Ludo, seat: number): boolean => RULES[g.mode].barrier && !g.lifted && g.caps[handOf(g, seat)[0]!] === 0;

const fits = (g: Ludo, seat: number, pos: number, die: number): boolean =>
  pos === HOME ? false : pos === YARD ? die === 6 : pos + die <= (barred(g, seat) ? LAST_TRACK : HOME);

/** Move one of the player's pieces by one die, capturing if it lands on a lone opponent. No turn logic. */
function advance(g: Ludo, { seat, piece, die }: Step): { pieces: number[][]; event: Ludo['event']; caps: number[] } {
  const pieces = g.pieces.map((r) => r.slice());
  const from = pieces[seat]![piece]!;
  // Leaving the yard costs a six; anything beyond it (both dice at once) carries on along the track.
  const to = from === YARD ? die - 6 : from + die;
  pieces[seat]![piece] = to;
  const mine = handOf(g, seat);
  const me = mine[0]!;

  let event: Ludo['event'] = { kind: 'none', seat: me };
  const idx = trackIndex(seat, to);
  if (idx !== null && !isSafe(g.mode, idx)) {
    for (const s of g.seats) {
      if (mine.includes(s)) continue;
      const hit = pieces[s]!.map((p, i) => (trackIndex(s, p) === idx ? i : -1)).filter((i) => i >= 0);
      // Pieces together do not protect each other. A landing sends back one piece, whatever else stands on the cell:
      // only a safe cell (which this branch never reaches) protects.
      if (hit.length >= 1) {
        pieces[s]![hit[0]!] = YARD;
        // Naija: the piece that captures does not stay where it landed. It goes straight home.
        if (RULES[g.mode].captureGoesHome) pieces[seat]![piece] = HOME;
        event = { kind: 'capture', seat: me, other: handOf(g, s)[0]! };
        break;
      }
    }
  }
  if (to === HOME) event = { kind: 'home', seat: me };
  return { pieces, event, caps: event.kind === 'capture' ? g.caps.map((c, i) => (i === me ? c + 1 : c)) : g.caps };
}

const finished = (g: Ludo, pieces: number[][]): boolean => {
  const hand = handOf(g, g.turn);
  return RULES[g.mode].oneHome ? hand.some((s) => pieces[s]!.some((p) => p === HOME)) : hand.every((s) => pieces[s]!.every((p) => p === HOME));
};
const without = (dice: number[], die: number): number[] => { const i = dice.indexOf(die); return dice.filter((_, n) => n !== i); };

/** Every way to use one of the unused dice, ignoring whether it wastes the other. */
function singles(g: Ludo): Step[] {
  return [...new Set(g.left)].flatMap((die) => handOf(g, g.turn).flatMap((seat) => g.pieces[seat]!.flatMap((pos, piece) => (fits(g, seat, pos, die) ? [{ seat, piece, die }] : []))));
}

/** The most dice that can still be used from here. Winning counts as using them all. */
function usable(g: Ludo): number {
  let best = 0;
  for (const step of singles(g)) {
    const { pieces, caps } = advance(g, step);
    if (finished(g, pieces)) return g.left.length;
    best = Math.max(best, 1 + usable({ ...g, pieces, caps, left: without(g.left, step.die) }));
    if (best === g.left.length) break;
  }
  return best;
}

/** The legal (colour, piece, die) choices. A player must use as many dice as the board allows. */
export function options(g: Ludo): Step[] {
  if (g.dice === null || g.winner !== null || g.doubles >= 3) return [];
  const most = usable(g);
  return singles(g).filter((step) => {
    const { pieces, caps } = advance(g, step);
    return finished(g, pieces) || 1 + usable({ ...g, pieces, caps, left: without(g.left, step.die) }) === most;
  });
}

/**
 * The move to play for the player, when they have no choice: every legal step uses the same die on pieces standing
 * in the same place (one piece, or pieces together, or all still in the yard). Null when there is a choice or no move.
 */
export function onlyMove(g: Ludo): Step | null {
  const [first, ...rest] = options(g);
  if (!first) return null;
  const at = (s: Step) => g.pieces[s.seat]![s.piece];
  return rest.every((o) => o.seat === first.seat && o.die === first.die && at(o) === at(first)) ? first : null;
}

/**
 * What to play for the player when only one piece can move (or pieces standing together, or all in the yard) and
 * nothing is at stake in how: the step to take now, else null. Unlike `onlyMove`, two different dice are not a
 * choice by themselves. It waits when playing the dice one at a time would end differently from both at once
 * (something to capture on the way), or when only one die fits and they lead to different places on the track.
 */
export function autoMove(g: Ludo): Step | null {
  const all = options(g);
  const first = all[0];
  if (!first) return null;
  const at = (s: Step) => g.pieces[s.seat]![s.piece]!;
  if (!all.every((o) => o.seat === first.seat && at(o) === at(first))) return null;
  const steps = all.filter((o) => o.piece === first.piece);
  if (sumMovable(g).some((o) => o.seat === first.seat && o.piece === first.piece)) {
    const together = String(moveSum(g, first).pieces);
    const sameEitherWay = steps.every((step) => {
      const half = move(g, step);
      return String(move(half, { ...step, die: half.left[0]! }).pieces) === together;
    });
    return sameEitherWay ? first : null;
  }
  if (steps.every((o) => o.die === first.die)) return first;
  // Only one of the two dice can be used. Take the bigger when it finishes the piece, or in the home column.
  const big = steps.reduce((a, b) => (b.die > a.die ? b : a));
  return at(big) > LAST_TRACK || at(big) + big.die === HOME ? big : null;
}

/** Pieces that may move now, with one particular die or with any. */
export function movable(g: Ludo, die?: number): { seat: number; piece: number }[] {
  const found = new Map<string, { seat: number; piece: number }>();
  for (const o of options(g)) if (die === undefined || o.die === die) found.set(`${o.seat}-${o.piece}`, { seat: o.seat, piece: o.piece });
  return [...found.values()];
}

/** Fasttrack: some piece sits at the end of the track with no capture yet to let it through. */
const waitingAtBarrier = (g: Ludo): boolean => RULES[g.mode].barrier && !g.lifted && g.hands.some((h) => g.caps[h[0]!] === 0 && h.some((s) => g.pieces[s]!.some((p) => p === LAST_TRACK)));

const nextSeat = (g: Ludo): number => g.hands[(g.hands.indexOf(handOf(g, g.turn)) + 1) % g.hands.length]![0]!;

/**
 * Put the dice on the table: two in Naija (`a` and `b`), one in Flex and Fasttrack (`a`; `b` is ignored).
 * Double six (Naija) or a six (Flex, Fasttrack) earns another roll; a third in a row is lost.
 * With nothing to move, or a lost third six, `pass` ends the roll.
 */
export function roll(g: Ludo, a: number, b: number): Ludo {
  if (g.dice !== null || g.winner !== null) return g;
  const dice = RULES[g.mode].dice === 2 ? [a, b] : [a];
  const six = dice.every((d) => d === 6);
  const doubles = six ? g.doubles + 1 : 0;
  const next: Ludo = { ...g, dice, left: [...dice], doubles, bonus: six && doubles < 3, event: { kind: six ? 'six' : 'none', seat: g.turn } };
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
  // Count rolls nobody could use while a piece waits at the barrier; any real move starts the count again.
  const stall = g.event.kind === 'noMove' && waitingAtBarrier(g) ? g.stall + 1 : 0;
  const lifted = g.lifted || stall >= STALL_LIMIT;
  return { ...g, dice: null, left: [], bonus: false, doubles: g.bonus ? g.doubles : 0, turn, stall, lifted, event: { kind: g.bonus && g.doubles > 0 ? 'six' : 'none', seat: turn } };
}

/** Use one die on one piece. What else earns another roll depends on the mode (see `RULES`). */
export function move(g: Ludo, { seat, piece, die }: Step): Ludo {
  if (!options(g).some((o) => o.seat === seat && o.piece === piece && o.die === die)) return g;
  return settle(g, advance(g, { seat, piece, die }), without(g.left, die));
}

/**
 * Pieces that can take both dice as one move: far enough from home for the total, or waiting in the yard with a six
 * to come out on. Only while both dice are unused, so never in the one-die modes.
 */
export function sumMovable(g: Ludo): { seat: number; piece: number }[] {
  if (g.dice === null || g.winner !== null || g.doubles >= 3 || g.left.length !== 2) return [];
  const total = g.left[0]! + g.left[1]!;
  return handOf(g, g.turn).flatMap((seat) => g.pieces[seat]!.flatMap((pos, piece) => {
    const ok = pos === YARD ? g.left.includes(6) : pos !== HOME && pos + total <= HOME;
    return ok ? [{ seat, piece }] : [];
  }));
}

/** Move one piece by both dice at once. It is a single move, so it only captures where it ends up. */
export function moveSum(g: Ludo, { seat, piece }: { seat: number; piece: number }): Ludo {
  if (!sumMovable(g).some((o) => o.seat === seat && o.piece === piece)) return g;
  return settle(g, advance(g, { seat, piece, die: g.left[0]! + g.left[1]! }), []);
}

/** What follows a move: a win, another die to use, or the next roll. */
function settle(g: Ludo, { pieces, event, caps }: ReturnType<typeof advance>, left: number[]): Ludo {
  if (finished(g, pieces)) return { ...g, pieces, caps, dice: null, left: [], bonus: false, doubles: 0, winner: g.turn, event: { kind: 'win', seat: g.turn } };
  const R = RULES[g.mode];
  const bonus = g.bonus || (R.again.capture && event.kind === 'capture') || (R.again.home && event.kind === 'home');
  const next: Ludo = { ...g, pieces, caps, left, bonus, event };
  if (left.length > 0) return next;
  const after = pass(next);
  // Keep the capture or home message on screen; otherwise announce a double six.
  return { ...after, event: event.kind === 'none' ? after.event : event };
}

/** Could an opponent reach this track cell with their next roll (up to both dice on one piece)? */
function threatened(g: Ludo, idx: number): number {
  if (isSafe(g.mode, idx)) return 0;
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

/**
 * Does an opponent's piece waiting in its yard threaten this cell by coming out? A piece leaves the yard onto its colour's start
 * cell, and where cells are not safe (Naija) that landing captures whatever stands there, and the piece that captures goes straight
 * home. So an opponent's house exit is the most dangerous cell on the track while they still have a piece to bring out.
 */
function exitThreat(g: Ludo, idx: number): number {
  if (isSafe(g.mode, idx)) return 0;
  const mine = handOf(g, g.turn);
  return g.seats.some((s) => !mine.includes(s) && SEATS[s]!.start === idx && g.pieces[s]!.some((p) => p === YARD)) ? 1 : 0;
}

/** About how often a roll brings a piece out (some die shows a six, two dice: 11 in 36). */
const EXIT_ODDS = 0.3;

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
      const cover = idx === null || isSafe(g.mode, idx) ? w.safe : -w.danger * threatened(end, idx);
      // Standing on an opponent's house exit risks the whole piece every time they roll a six, whatever the bot's temper.
      const atRisk = idx === null ? 0 : EXIT_ODDS * exitThreat(end, idx) * (w.exit + pos);
      return sum + w.exit + pos + (w.lead * pos * pos) / HOME + cover - atRisk;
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

/**
 * A player leaves for good. Their colours come off the board and the game goes on without them; the last player left wins.
 * `hand` is the player's place in `g.hands`.
 */
export function resignPlayer(g: Ludo, hand: number): Ludo {
  if (g.winner !== null || hand < 0 || hand >= g.hands.length) return g;
  const gone = g.hands[hand]!;
  const hands = g.hands.filter((_, i) => i !== hand);
  const seats = g.seats.filter((s) => !gone.includes(s));
  if (hands.length === 1) return { ...g, hands, seats, dice: null, left: [], bonus: false, doubles: 0, winner: hands[0]![0]!, turn: hands[0]![0]!, event: { kind: 'win', seat: hands[0]![0]! } };
  const wasTurn = gone.includes(g.turn);
  const turn = wasTurn ? hands[hand % hands.length]![0]! : g.turn;
  return { ...g, hands, seats, turn, ...(wasTurn ? { dice: null, left: [], bonus: false, doubles: 0 } : {}), event: { kind: 'none', seat: turn } };
}
