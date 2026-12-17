/**
 * Draughts (checkers) on 8×8, 10×10 or 12×12 boards. `MODES` holds the variants; the classic rules are:
 *
 *  - Pieces stand on the dark squares only. Side 0 starts at the bottom and moves up; side 1 starts at the top and moves down.
 *  - A man moves one square diagonally forward. A king moves one square diagonally in any direction, or with flying kings
 *    (`flying`, the default for a new game) any number of empty squares along a diagonal.
 *  - A capture is a jump over an adjacent enemy piece onto the empty square behind it. Men jump forward only, kings both ways.
 *    A flying king jumps an enemy piece anywhere along a diagonal, over empty squares, and lands on any empty square past it.
 *  - Capturing is compulsory. A piece that can jump again after a capture must keep jumping in the same turn, and the
 *    player may choose which jump to make when there are several.
 *  - A man that reaches the far row becomes a king, and the turn ends there even if it could jump on.
 *  - A player with no piece left, or no move, loses. 40 moves each without a capture or a man moving is a draw.
 *
 * The state moves one *step* (one slide or one jump) at a time, so a screen can show a multi-jump hop by hop: while
 * `chain` is set, the same player is still moving and only that piece can jump.
 */

export type Side = 0 | 1;

/** `id` follows a piece around the board for as long as it lives, so a screen can animate it. */
export interface Piece { id: number; side: Side; king: boolean }

/** One slide or one jump. `over` is the square jumped over (the captured piece), for a jump. */
export interface Step { from: number; to: number; over?: number }

export type End = 'none' | 'wiped' | 'blocked' | 'resigned' | 'quiet';

export interface Draughts {
  /** 64, 100 or 144 squares, row by row from the top; index = row * width + column. Only dark squares ever hold a piece. */
  board: (Piece | null)[];
  turn: Side;
  /** The square of a piece that has just jumped and must jump again; null otherwise. */
  chain: number | null;
  winner: Side | null;
  draw: boolean;
  end: End;
  /** Half-moves since a capture or a man moving; 80 is a draw. */
  quiet: number;
  /** The steps of the turn in progress, or of the last turn once it is over. */
  last: Step[];
  /** Turns played so far. */
  turns: number;
  /** Kings fly: they move and capture along a whole diagonal. Missing on a game saved before the option existed, which means no. */
  flying?: boolean;
  /** Men may also jump backwards (they still only move forwards). */
  backward?: boolean;
  /** A turn must take the most pieces it can: of the jumps on offer only those that start the longest run are legal. */
  majority?: boolean;
  /** Board with its long diagonal on the other side (Naija draughts). */
  mirrored?: boolean;
  /**
   * Crowning during a capture. Unset: the turn ends on the far row. `pass`: a man that can jump on stays a man, and is
   * only crowned if the turn ends there. `promote`: it becomes a king at once and jumps on as one.
   * With either, captured pieces stay on the board until the turn ends and cannot be jumped twice.
   */
  crown?: 'pass' | 'promote';
  /** Squares captured earlier in this turn, still on the board. */
  taken?: number[];
}

export type BoardSize = 8 | 10 | 12;
export type Options = Pick<Draughts, 'backward' | 'majority' | 'mirrored' | 'crown'> & { size?: BoardSize };
export type Mode = 'classic' | 'naija' | 'international' | 'brazilian' | 'russian' | 'pool' | 'canadian';
const WORLD: Options = { backward: true, majority: true, crown: 'pass' };
/** Preset rules. Every mode but `classic` has flying kings; `classic` takes the player's own switches. */
export const MODES: Record<Mode, Options> = {
  classic: {},
  naija: { ...WORLD, size: 10, mirrored: true },
  international: { ...WORLD, size: 10 },
  brazilian: { ...WORLD, size: 8 },
  russian: { size: 8, backward: true, crown: 'promote' },
  pool: { size: 8, backward: true, crown: 'pass' },
  canadian: { ...WORLD, size: 12 },
};

export const SIZE = 8;
export const QUIET_LIMIT = 80;

/** The width of a board, from its number of squares. */
export const sizeOf = (board: readonly unknown[]): number => Math.sqrt(board.length);
export const rowOf = (i: number, size = SIZE): number => Math.floor(i / size);
export const colOf = (i: number, size = SIZE): number => i % size;
export const isDark = (i: number, size = SIZE, mirrored = false): boolean => (rowOf(i, size) + colOf(i, size)) % 2 === (mirrored ? 0 : 1);
/** Chess-style name: a1 is the bottom left corner from side 0's seat. */
export const squareName = (i: number, size = SIZE): string => `${'abcdefghijkl'[colOf(i, size)]}${size - rowOf(i, size)}`;
/** The row a man of this side must reach to be crowned. */
const kingRow = (side: Side, size: number): number => (side === 0 ? 0 : size - 1);

export function newGame(flying = true, options: Options = {}): Draughts {
  const { size = SIZE, mirrored, backward, majority, crown } = options;
  const rows = size / 2 - 1;
  let id = 0;
  const board: (Piece | null)[] = Array.from({ length: size * size }, () => null);
  for (const side of [1, 0] as const) {
    for (let i = 0; i < board.length; i++) {
      const r = rowOf(i, size);
      if (isDark(i, size, mirrored) && (side === 1 ? r < rows : r >= size - rows)) board[i] = { id: id++, side, king: false };
    }
  }
  return { board, turn: 0, chain: null, winner: null, draw: false, end: 'none', quiet: 0, last: [], turns: 0, flying, ...(backward ? { backward } : {}), ...(majority ? { majority } : {}), ...(mirrored ? { mirrored } : {}), ...(crown ? { crown } : {}) };
}

const ALL: readonly (readonly [number, number])[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const FORWARD: Record<Side, readonly (readonly [number, number])[]> = { 0: [[-1, -1], [-1, 1]], 1: [[1, -1], [1, 1]] };
const dirsOf = (p: Piece) => (p.king ? ALL : FORWARD[p.side]);
const inside = (r: number, c: number, n: number): boolean => r >= 0 && r < n && c >= 0 && c < n;

/** The jumps the piece on `from` could make now. A flying king may jump from afar and land on any empty square beyond. */
export function jumpsFrom(board: readonly (Piece | null)[], from: number, flying = false, backward = false, taken: readonly number[] = []): Step[] {
  const p = board[from];
  if (!p) return [];
  const out: Step[] = [];
  const n = sizeOf(board);
  const far = flying && p.king;
  for (const [dr, dc] of backward ? ALL : dirsOf(p)) {
    let r = rowOf(from, n) + dr, c = colOf(from, n) + dc;
    // A flying king first runs over the empty squares in front of it.
    while (far && inside(r, c, n) && board[r * n + c] === null) { r += dr; c += dc; }
    if (!inside(r, c, n)) continue;
    const over = board[r * n + c];
    if (!over || over.side === p.side || taken.includes(r * n + c)) continue;
    let r2 = r + dr, c2 = c + dc;
    while (inside(r2, c2, n) && board[r2 * n + c2] === null) {
      out.push({ from, to: r2 * n + c2, over: r * n + c });
      if (!far) break;
      r2 += dr; c2 += dc;
    }
  }
  return out;
}

/** The slides the piece on `from` could make now. A flying king may slide as far as the diagonal is empty. */
export function slidesFrom(board: readonly (Piece | null)[], from: number, flying = false): Step[] {
  const p = board[from];
  if (!p) return [];
  const out: Step[] = [];
  const n = sizeOf(board);
  const far = flying && p.king;
  for (const [dr, dc] of dirsOf(p)) {
    let r = rowOf(from, n) + dr, c = colOf(from, n) + dc;
    while (inside(r, c, n) && board[r * n + c] === null) {
      out.push({ from, to: r * n + c });
      if (!far) break;
      r += dr; c += dc;
    }
  }
  return out;
}

/** The piece after jumping or sliding to `to`, before the turn is over. */
function landed(g: Draughts, piece: Piece, to: number, jumped: boolean): Piece {
  const n = sizeOf(g.board);
  if (piece.king || rowOf(to, n) !== kingRow(piece.side, n)) return piece;
  // In `pass` a jumping man is crowned only once the turn ends, which `play` sees to.
  return jumped && g.crown === 'pass' ? piece : { ...piece, king: true };
}

/** The board after one jump, and whether the same piece may go on. */
function jump(g: Draughts, step: Step): { board: (Piece | null)[]; taken: number[]; more: Step[] } {
  const board = g.board.slice();
  const piece = board[step.from]!;
  board[step.from] = null;
  const moved = landed(g, piece, step.to, true);
  board[step.to] = moved;
  const taken = g.crown ? [...(g.taken ?? []), step.over!] : [];
  if (!g.crown) board[step.over!] = null;
  const stop = !g.crown && moved.king && !piece.king;
  return { board, taken, more: stop ? [] : jumpsFrom(board, step.to, g.flying, g.backward, taken) };
}

/** The most pieces the piece that has just taken `step` could capture in all, counting that step. */
function runLength(g: Draughts, step: Step): number {
  const { board, taken, more } = jump(g, step);
  let best = 0;
  for (const j of more) best = Math.max(best, runLength({ ...g, board, taken }, j));
  return 1 + best;
}

/** Every step the player to move may take. When any jump exists only jumps are legal (and only by the piece mid-chain). */
export function legalSteps(g: Draughts): Step[] {
  if (g.winner !== null || g.draw) return [];
  const only = (jumps: Step[]): Step[] => {
    if (!g.majority || jumps.length < 2) return jumps;
    const len = jumps.map((j) => runLength(g, j));
    const most = Math.max(...len);
    return jumps.filter((_, k) => len[k] === most);
  };
  if (g.chain !== null) return only(jumpsFrom(g.board, g.chain, g.flying, g.backward, g.taken));
  const jumps: Step[] = [], slides: Step[] = [];
  g.board.forEach((p, i) => {
    if (!p || p.side !== g.turn) return;
    jumps.push(...jumpsFrom(g.board, i, g.flying, g.backward));
    slides.push(...slidesFrom(g.board, i, g.flying));
  });
  return jumps.length > 0 ? only(jumps) : slides;
}

/** Squares of the pieces that can move right now. */
export const movablePieces = (g: Draughts): number[] => [...new Set(legalSteps(g).map((s) => s.from))];

/** True when the player to move has to capture. */
export const mustCapture = (g: Draughts): boolean => legalSteps(g).some((s) => s.over !== undefined);

export const count = (g: Draughts, side: Side): number => g.board.filter((p) => p?.side === side).length;
export const kings = (g: Draughts, side: Side): number => g.board.filter((p) => p?.side === side && p.king).length;

/** Take one step. Throws when it is not one of `legalSteps`. */
export function play(g: Draughts, step: Step): Draughts {
  const legal = legalSteps(g).find((s) => s.from === step.from && s.to === step.to);
  if (!legal) throw new Error(`Illegal step ${squareName(step.from)}-${squareName(step.to)}`);
  const piece = g.board[legal.from]!;
  const quiet = legal.over !== undefined || !piece.king ? 0 : g.quiet + 1;
  const last = g.chain !== null ? [...g.last, legal] : [legal];
  let board: (Piece | null)[], taken: number[] = [];
  if (legal.over !== undefined) {
    const j = jump(g, legal);
    ({ board, taken } = j);
    // A piece that has just jumped carries on while it can.
    if (j.more.length > 0) return { ...g, board, quiet, last, chain: legal.to, ...(g.crown ? { taken } : {}) };
  } else {
    board = g.board.slice();
    board[legal.from] = null;
    board[legal.to] = landed(g, piece, legal.to, false);
  }
  // The turn is over: clear the captured pieces and crown a man that stopped on the far row.
  for (const i of taken) board[i] = null;
  const end = board[legal.to]!, n = sizeOf(board);
  if (!end.king && rowOf(legal.to, n) === kingRow(end.side, n)) board[legal.to] = { ...end, king: true };
  const base: Draughts = { ...g, board, quiet, last, chain: null };
  delete base.taken;

  const next: Draughts = { ...base, turn: (1 - g.turn) as Side, turns: g.turns + 1 };
  if (!next.board.some((p) => p?.side === next.turn)) return { ...next, winner: g.turn, end: 'wiped' };
  if (legalSteps(next).length === 0) return { ...next, winner: g.turn, end: 'blocked' };
  if (next.quiet >= QUIET_LIMIT) return { ...next, draw: true, end: 'quiet' };
  return next;
}

/** `side` gives up; the other side wins. */
export function resign(g: Draughts, side: Side): Draughts {
  if (g.winner !== null || g.draw) return g;
  return { ...g, winner: (1 - side) as Side, end: 'resigned', chain: null };
}

// ---------------------------------------------------------------- the bot

export type Level = 'easy' | 'medium' | 'hard';
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard'];

/** Search depth in turns, a cap on the positions looked at, and how often the bot just plays any legal move. */
const LEVEL: Record<Level, { depth: number; budget: number; slip: number }> = {
  easy: { depth: 2, budget: 3_000, slip: 0.3 },
  medium: { depth: 5, budget: 25_000, slip: 0 },
  hard: { depth: 9, budget: 70_000, slip: 0 },
};

const WIN = 100_000;

/** How good the position is for `side`: material first, then how far men have come, the centre and the back rank. */
export function evaluate(g: Draughts, side: Side): number {
  let score = 0;
  g.board.forEach((p, i) => {
    if (!p) return;
    const n = sizeOf(g.board), r = rowOf(i, n), c = colOf(i, n);
    // A flying king rules the board, so it is worth much more than a king that creeps.
    let v = p.king ? (g.flying ? 300 : 175) : 100;
    if (!p.king) {
      v += (p.side === 0 ? n - 1 - r : r) * 4;
      if ((p.side === 0 && r === n - 1) || (p.side === 1 && r === 0)) v += 6; // a man at home keeps kings out
    }
    if (r >= 2 && r <= n - 3 && c >= 2 && c <= n - 3) v += 3;
    score += p.side === side ? v : -v;
  });
  return score;
}

class OutOfBudget extends Error {}

/** Negamax with alpha-beta. A chain of jumps keeps the same side to move, so it costs no depth. */
function search(g: Draughts, depth: number, alpha: number, beta: number, budget: { left: number }): number {
  if (g.winner !== null) return g.winner === g.turn ? WIN + depth : -(WIN + depth);
  if (g.draw) return 0;
  if (depth <= 0 && g.chain === null) return evaluate(g, g.turn);
  if (--budget.left < 0) throw new OutOfBudget();
  let best = -Infinity;
  for (const step of legalSteps(g)) {
    const next = play(g, step);
    const v = next.turn === g.turn ? search(next, depth, alpha, beta, budget) : -search(next, depth - 1, -beta, -alpha, budget);
    if (v > best) best = v;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * The step the bot plays. Deeper levels look further ahead (iterative deepening, so a search that runs out of its
 * budget falls back to the last depth it finished). Equal choices are broken at random with `rand`.
 */
export function botStep(g: Draughts, level: Level = 'medium', rand: () => number = Math.random): Step {
  const steps = legalSteps(g);
  if (steps.length === 0) throw new Error('No legal step');
  if (steps.length === 1) return steps[0]!;
  const cfg = LEVEL[level];
  if (cfg.slip > 0 && rand() < cfg.slip) return steps[Math.floor(rand() * steps.length)]!;
  let pick: Step[] = steps;
  const budget = { left: cfg.budget };
  for (let depth = 1; depth <= cfg.depth; depth++) {
    try {
      let best = -Infinity, top: Step[] = [];
      let alpha = -Infinity;
      for (const step of steps) {
        const next = play(g, step);
        const v = next.turn === g.turn ? search(next, depth, alpha, Infinity, budget) : -search(next, depth - 1, -Infinity, -alpha, budget);
        if (v > best) { best = v; top = [step]; } else if (v === best) top.push(step);
        // Equal scores must all be found, so alpha only moves up to just below the best.
        alpha = Math.max(alpha, best - 1);
      }
      pick = top;
      if (Math.abs(best) >= WIN) break; // a forced win or loss does not get clearer with depth
    } catch (e) {
      if (e instanceof OutOfBudget) break;
      throw e;
    }
  }
  return pick[Math.floor(rand() * pick.length)]!;
}
