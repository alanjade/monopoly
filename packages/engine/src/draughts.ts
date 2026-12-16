/**
 * Draughts (checkers) on an 8×8 board: the English rules.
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
  /** 64 squares, row by row from the top; index = row * 8 + column. Only dark squares ever hold a piece. */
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
}

export const SIZE = 8;
export const QUIET_LIMIT = 80;

export const rowOf = (i: number): number => Math.floor(i / SIZE);
export const colOf = (i: number): number => i % SIZE;
export const isDark = (i: number): boolean => (rowOf(i) + colOf(i)) % 2 === 1;
/** Chess-style name: a1 is the bottom left corner from side 0's seat. */
export const squareName = (i: number): string => `${'abcdefgh'[colOf(i)]}${SIZE - rowOf(i)}`;
/** The row a man of this side must reach to be crowned. */
const kingRow = (side: Side): number => (side === 0 ? 0 : SIZE - 1);

export function newGame(flying = true, options: { backward?: boolean; majority?: boolean } = {}): Draughts {
  const board: (Piece | null)[] = Array.from({ length: SIZE * SIZE }, () => null);
  let id = 0;
  for (let i = 0; i < board.length; i++) {
    if (!isDark(i)) continue;
    if (rowOf(i) < 3) board[i] = { id: id++, side: 1, king: false };
  }
  for (let i = 0; i < board.length; i++) {
    if (!isDark(i)) continue;
    if (rowOf(i) > 4) board[i] = { id: id++, side: 0, king: false };
  }
  return { board, turn: 0, chain: null, winner: null, draw: false, end: 'none', quiet: 0, last: [], turns: 0, flying, ...(options.backward ? { backward: true } : {}), ...(options.majority ? { majority: true } : {}) };
}

const ALL: readonly (readonly [number, number])[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const FORWARD: Record<Side, readonly (readonly [number, number])[]> = { 0: [[-1, -1], [-1, 1]], 1: [[1, -1], [1, 1]] };
const dirsOf = (p: Piece) => (p.king ? ALL : FORWARD[p.side]);
const inside = (r: number, c: number): boolean => r >= 0 && r < SIZE && c >= 0 && c < SIZE;

/** The jumps the piece on `from` could make now. A flying king may jump from afar and land on any empty square beyond. */
export function jumpsFrom(board: readonly (Piece | null)[], from: number, flying = false, backward = false): Step[] {
  const p = board[from];
  if (!p) return [];
  const out: Step[] = [];
  const far = flying && p.king;
  for (const [dr, dc] of backward ? ALL : dirsOf(p)) {
    let r = rowOf(from) + dr, c = colOf(from) + dc;
    // A flying king first runs over the empty squares in front of it.
    while (far && inside(r, c) && board[r * SIZE + c] === null) { r += dr; c += dc; }
    if (!inside(r, c)) continue;
    const over = board[r * SIZE + c];
    if (!over || over.side === p.side) continue;
    let r2 = r + dr, c2 = c + dc;
    while (inside(r2, c2) && board[r2 * SIZE + c2] === null) {
      out.push({ from, to: r2 * SIZE + c2, over: r * SIZE + c });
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
  const far = flying && p.king;
  for (const [dr, dc] of dirsOf(p)) {
    let r = rowOf(from) + dr, c = colOf(from) + dc;
    while (inside(r, c) && board[r * SIZE + c] === null) {
      out.push({ from, to: r * SIZE + c });
      if (!far) break;
      r += dr; c += dc;
    }
  }
  return out;
}

/** The most pieces the piece that has just taken `step` could capture in all, counting that step. A crowning ends the run. */
function runLength(g: Draughts, step: Step): number {
  const board = g.board.slice();
  const piece = board[step.from]!;
  board[step.from] = null; board[step.over!] = null;
  const crowned = !piece.king && rowOf(step.to) === kingRow(piece.side);
  board[step.to] = crowned ? { ...piece, king: true } : piece;
  if (crowned) return 1;
  let best = 0;
  for (const j of jumpsFrom(board, step.to, g.flying, g.backward)) best = Math.max(best, runLength({ ...g, board }, j));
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
  if (g.chain !== null) return only(jumpsFrom(g.board, g.chain, g.flying, g.backward));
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
  const board = g.board.slice();
  const piece = board[legal.from]!;
  board[legal.from] = null;
  let crowned = false;
  let moved: Piece = piece;
  if (!piece.king && rowOf(legal.to) === kingRow(piece.side)) { moved = { ...piece, king: true }; crowned = true; }
  board[legal.to] = moved;
  if (legal.over !== undefined) board[legal.over] = null;

  const quiet = legal.over !== undefined || !piece.king ? 0 : g.quiet + 1;
  const last = g.chain !== null ? [...g.last, legal] : [legal];
  const base: Draughts = { ...g, board, quiet, last, chain: null };

  // A piece that has just jumped carries on while it can, unless it was crowned on the way.
  if (legal.over !== undefined && !crowned && jumpsFrom(board, legal.to, g.flying, g.backward).length > 0) return { ...base, chain: legal.to };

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
    const r = rowOf(i), c = colOf(i);
    // A flying king rules the board, so it is worth much more than a king that creeps.
    let v = p.king ? (g.flying ? 300 : 175) : 100;
    if (!p.king) {
      v += (p.side === 0 ? SIZE - 1 - r : r) * 4;
      if ((p.side === 0 && r === SIZE - 1) || (p.side === 1 && r === 0)) v += 6; // a man at home keeps kings out
    }
    if (r >= 2 && r <= 5 && c >= 2 && c <= 5) v += 3;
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
