/** Tic-tac-toe and its variants. Cells run left to right, top to bottom. Side 0 (X) moves first. */
export type Side = 0 | 1;
export type Level = 'easy' | 'medium' | 'hard';
/**
 * classic: three in a row on 3x3. vanishing: the same, but a side keeps three marks and its oldest goes when it places a fourth.
 * misere: three in a row loses. big: four in a row on 5x5.
 */
export type Mode = 'classic' | 'vanishing' | 'misere' | 'big';
export const MODES: readonly Mode[] = ['classic', 'vanishing', 'misere', 'big'];
export interface TicTacToe {
  mode: Mode; cells: (Side | null)[]; turn: Side; winner: Side | null; draw: boolean; line: number[] | null;
  /** Each side's marks, oldest first. */
  marks: [number[], number[]];
  /** The last cell taken. */
  last: number | null;
  /** Marks placed so far. */
  moves: number;
  /** Set when the game ended because a player gave it up. */
  resigned?: boolean;
}

/** A vanishing board never fills, so the game is drawn after this many placements. */
export const VANISHING_LIMIT = 30;

export const sizeOf = (mode: Mode): number => (mode === 'big' ? 5 : 3);

function linesFor(size: number, need: number): number[][] {
  const out: number[][] = [];
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
    for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]] as const) {
      const endR = r + dr * (need - 1); const endC = c + dc * (need - 1);
      if (endR < size && endC >= 0 && endC < size) out.push(Array.from({ length: need }, (_, i) => (r + dr * i) * size + c + dc * i));
    }
  }
  return out;
}
const SMALL = linesFor(3, 3);
const BIG = linesFor(5, 4);
const lines = (mode: Mode) => (mode === 'big' ? BIG : SMALL);

export const newGame = (mode: Mode = 'classic'): TicTacToe => ({
  mode, cells: Array<Side | null>(sizeOf(mode) ** 2).fill(null), turn: 0, winner: null, draw: false, line: null, marks: [[], []], last: null, moves: 0,
});

export const legalMoves = (g: TicTacToe): number[] =>
  g.winner !== null || g.draw ? [] : g.cells.flatMap((c, i) => (c === null ? [i] : []));

/** In vanishing, the mark the side to move will lose on its next placement. */
export const fading = (g: TicTacToe): number | null =>
  g.mode === 'vanishing' && g.winner === null && g.marks[g.turn].length === 3 ? g.marks[g.turn][0]! : null;

/** The game after the side to move takes `cell`. An illegal move returns the game unchanged. */
export function play(g: TicTacToe, cell: number): TicTacToe {
  if (g.winner !== null || g.draw || g.cells[cell] !== null) return g;
  const side = g.turn; const other = (1 - side) as Side;
  const cells = g.cells.slice();
  let own = [...g.marks[side], cell];
  const gone = fading(g);
  if (gone !== null) { cells[gone] = null; own = own.slice(1); }
  cells[cell] = side;
  const moves = (g.moves ?? 0) + 1;
  const line = lines(g.mode).find((l) => l.every((i) => cells[i] === side)) ?? null;
  return {
    mode: g.mode, cells, turn: other, last: cell, moves,
    marks: side === 0 ? [own, g.marks[1]] : [g.marks[0], own],
    winner: line ? (g.mode === 'misere' ? other : side) : null,
    draw: !line && (cells.every((c) => c !== null) || (g.mode === 'vanishing' && moves >= VANISHING_LIMIT)),
    line: line ? [...line] : null,
  };
}

/** `side` gives the game up. A finished game is returned unchanged. */
export const resign = (g: TicTacToe, side: Side): TicTacToe =>
  g.winner !== null || g.draw ? g : { ...g, winner: (1 - side) as Side, resigned: true };

export const cleanMode = (raw: unknown): Mode => MODES.find((m) => m === raw) ?? 'classic';

const WIN = 100_000;
/** How far ahead hard looks. 9 is the whole of a 3x3 game. */
const DEPTH: Record<Mode, number> = { classic: 9, misere: 9, vanishing: 8, big: 4 };

/** A guess at an unfinished position: open lines count for their owner, fuller ones far more. */
function guess(g: TicTacToe): number {
  let total = 0;
  for (const l of lines(g.mode)) {
    let mine = 0; let theirs = 0;
    for (const i of l) { if (g.cells[i] === g.turn) mine++; else if (g.cells[i] !== null) theirs++; }
    if (!theirs) total += mine ** 3;
    if (!mine) total -= theirs ** 3;
  }
  return total;
}

/** The value for the side to move (negamax with alpha-beta). A quicker win scores higher. */
function search(g: TicTacToe, depth: number, alpha: number, beta: number): number {
  if (g.winner !== null) return (g.winner === g.turn ? 1 : -1) * (WIN + depth);
  if (g.draw) return 0;
  if (depth === 0) return guess(g);
  let best = -Infinity;
  for (const m of legalMoves(g)) {
    best = Math.max(best, -search(play(g, m), depth - 1, -beta, -alpha));
    alpha = Math.max(alpha, best);
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * easy: any free cell. medium: wins when it can and avoids handing over the game at once. hard: looks ahead
 * (on a 3x3 classic board it never loses). `random` is there so tests can fix the choice.
 */
export function botMove(g: TicTacToe, level: Level, random: () => number = Math.random): number {
  const moves = legalMoves(g);
  const pick = (list: number[]) => list[Math.floor(random() * list.length)]!;
  if (level === 'easy') return pick(moves);
  if (level === 'medium') {
    const win = moves.find((m) => play(g, m).winner === g.turn);
    if (win !== undefined) return win;
    const safe = moves.filter((m) => {
      const next = play(g, m);
      if (next.winner !== null) return false;
      // Would the other side win if this cell were left for it, or has it a winning reply?
      return !legalMoves(next).some((r) => play(next, r).winner === next.turn);
    });
    return pick(safe.length ? safe : moves);
  }
  const scored = moves.map((m) => [m, -search(play(g, m), DEPTH[g.mode] - 1, -Infinity, Infinity)] as const);
  const best = Math.max(...scored.map(([, s]) => s));
  return pick(scored.filter(([, s]) => s === best).map(([m]) => m));
}
