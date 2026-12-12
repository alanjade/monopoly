'use client';

import type { GameState } from '@lagos/engine';
import { Board } from './Board';
import type { Mark } from './Board';

/** A small board that shows where the squares under discussion are. */
export function OfferBoard({ state, colors, marks, legend = [] }: { state: GameState; colors: string[]; marks: Record<number, Mark>; legend?: { mark: Mark; label: string }[] }) {
  return (
    <div className="offer-board">
      <Board state={state} colors={colors} active={-1} marks={marks}>
        {legend.map((l) => <span key={l.mark} className={`key ${l.mark}`}>{l.label}</span>)}
      </Board>
    </div>
  );
}
