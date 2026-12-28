'use client';

import { useEffect, useRef } from 'react';
import { tictactoe as ttt } from '@lagos/engine';
import { playCue } from '@/lib/sound';
import { buzz } from '@/lib/settings';

const MARKS = ['X', 'O'] as const;

export function TicTacToeBoard({ g, enabled, allowed, onPick }: { g: ttt.TicTacToe; enabled: boolean; /** When given, only these cells can be taken. */ allowed?: number[]; onPick: (cell: number) => void }) {
  const gone = ttt.fading(g);
  // A cue for each new mark, whoever placed it. Nothing on the first render, so a resumed game is quiet.
  const seen = useRef(`${g.moves}:${g.winner}`);
  useEffect(() => {
    const now = `${g.moves}:${g.winner}`;
    if (now === seen.current) return;
    seen.current = now;
    if (g.last !== null) buzz(g.winner !== null ? 120 : 25);
    if (g.winner !== null) playCue('win');
    else if (g.draw) playCue('pay');
    else if (g.last !== null) playCue('hop');
  }, [g]);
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
