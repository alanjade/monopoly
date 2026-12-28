/** Tic-tac-toe. Cells run 0-8, left to right, top to bottom. Side 0 (X) moves first. */
export type Side = 0 | 1;
export type Level = 'easy' | 'medium' | 'hard';
export interface TicTacToe { cells: (Side | null)[]; turn: Side; winner: Side | null; draw: boolean; line: number[] | null }

export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const;

export const newGame = (): TicTacToe => ({ cells: Array<Side | null>(9).fill(null), turn: 0, winner: null, draw: false, line: null });

export const legalMoves = (g: TicTacToe): number[] =>
  g.winner !== null || g.draw ? [] : g.cells.flatMap((c, i) => (c === null ? [i] : []));

/** The game after the side to move takes `cell`. An illegal move returns the game unchanged. */
export function play(g: TicTacToe, cell: number): TicTacToe {
  if (!legalMoves(g).includes(cell)) return g;
  const cells = g.cells.slice();
  cells[cell] = g.turn;
  const line = LINES.find((l) => l.every((i) => cells[i] === g.turn));
  return {
    cells,
    turn: (1 - g.turn) as Side,
    winner: line ? g.turn : null,
    draw: !line && cells.every((c) => c !== null),
    line: line ? [...line] : null,
  };
}

/** The result for the side to move, searching to the end. A quicker win scores higher. */
function score(g: TicTacToe): number {
  if (g.winner !== null) return -(1 + g.cells.filter((c) => c === null).length);
  if (g.draw) return 0;
  return Math.max(...legalMoves(g).map((m) => -score(play(g, m))));
}

/**
 * easy: any free cell. medium: wins or blocks when it can, else any free cell. hard: never loses.
 * `random` is there so tests can fix the choice.
 */
export function botMove(g: TicTacToe, level: Level, random: () => number = Math.random): number {
  const moves = legalMoves(g);
  const pick = (list: number[]) => list[Math.floor(random() * list.length)]!;
  if (level === 'easy') return pick(moves);
  if (level === 'medium') {
    const win = moves.find((m) => play(g, m).winner === g.turn);
    if (win !== undefined) return win;
    const block = moves.find((m) => play({ ...g, turn: (1 - g.turn) as Side }, m).winner !== null);
    return block ?? pick(moves);
  }
  const scored = moves.map((m) => [m, -score(play(g, m))] as const);
  const best = Math.max(...scored.map(([, s]) => s));
  return pick(scored.filter(([, s]) => s === best).map(([m]) => m));
}
