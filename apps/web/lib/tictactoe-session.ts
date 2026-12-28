import { tictactoe as ttt } from '@lagos/engine';

/** An unfinished one-phone game. */
export interface TicTacToeSession { g: ttt.TicTacToe; vs: 'bot' | 'two'; level: ttt.Level; names: [string, string] }

const KEY = 'lagos-tycoon:tictactoe';

const isGame = (g: ttt.TicTacToe | undefined): boolean => {
  if (!g || !ttt.MODES.includes(g.mode) || g.winner !== null || g.draw || (g.turn !== 0 && g.turn !== 1)) return false;
  const n = ttt.sizeOf(g.mode) ** 2;
  return Array.isArray(g.cells) && g.cells.length === n && g.cells.every((c) => c === null || c === 0 || c === 1)
    && Array.isArray(g.marks) && g.marks.length === 2
    && g.marks.every((m, side) => Array.isArray(m) && m.every((i) => g.cells[i] === side) && m.length === g.cells.filter((c) => c === side).length);
};

export function loadTicTacToe(): TicTacToeSession | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as TicTacToeSession | null;
    if (!s || !isGame(s.g) || (s.vs !== 'bot' && s.vs !== 'two') || !['easy', 'medium', 'hard'].includes(s.level)
      || !Array.isArray(s.names) || s.names.length !== 2 || !s.names.every((x) => typeof x === 'string')) return null;
    return s;
  } catch { return null; }
}

/** A finished game is not worth resuming, so it is removed. */
export function saveTicTacToe(s: TicTacToeSession): void {
  try {
    if (s.g.winner !== null || s.g.draw) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* no storage: the game just is not saved */ }
}
