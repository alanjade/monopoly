'use client';

import { tictactoe as ttt } from '@lagos/engine';

const MARKS = ['X', 'O'] as const;

export function TicTacToeBoard({ g, enabled, allowed, onPick }: { g: ttt.TicTacToe; enabled: boolean; /** When given, only these cells can be taken. */ allowed?: number[]; onPick: (cell: number) => void }) {
  const gone = ttt.fading(g);
  return (
    <div className={ttt.sizeOf(g.mode) === 5 ? 'ttt-board big' : 'ttt-board'}>
      {g.cells.map((c, i) => (
        <button key={i} className={`ttt-cell${g.line?.includes(i) ? ' win' : ''}${gone === i ? ' fading' : ''}`} disabled={!enabled || c !== null || (allowed !== undefined && !allowed.includes(i))}
          aria-label={`${i + 1}${c === null ? '' : ` ${MARKS[c]}`}`} onClick={() => onPick(i)}>
          {c === null ? '' : MARKS[c]}
        </button>
      ))}
    </div>
  );
}
