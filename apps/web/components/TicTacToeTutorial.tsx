'use client';

import { useState } from 'react';
import { tictactoe as ttt } from '@lagos/engine';
import { useT } from '@/lib/use-t';
import { TicTacToeBoard } from './TicTacToeBoard';

type Key = Parameters<ReturnType<typeof useT>>[0];

/** A hand-set board with X to move. `x` and `o` are each side's marks, oldest first. */
const position = (mode: ttt.Mode, x: number[], o: number[]): ttt.TicTacToe => {
  const g = ttt.newGame(mode);
  for (const i of x) g.cells[i] = 0;
  for (const i of o) g.cells[i] = 1;
  return { ...g, marks: [[...x], [...o]] };
};

/** Each step asks for one of the cells in `pick`; a step without any is only read. */
export const TTT_STEPS: { text: Key; pick?: number[]; start: () => ttt.TicTacToe }[] = [
  { text: 'ttt.l.intro', pick: [2], start: () => position('classic', [0, 1], [3, 4]) },
  { text: 'ttt.l.block', pick: [2], start: () => position('classic', [4, 8], [0, 1]) },
  { text: 'ttt.l.vanishing', pick: [7], start: () => position('vanishing', [0, 4, 1], [3, 5, 8]) },
  { text: 'ttt.l.misere', pick: [4, 5, 6, 7], start: () => position('misere', [0, 1], [3, 8]) },
  { text: 'ttt.l.big', pick: [8], start: () => position('big', [5, 6, 7], [0, 1, 2]) },
  { text: 'ttt.l.done', start: () => ttt.newGame() },
];

/** A short guided practice, one step per rule. */
export function TicTacToeTutorial({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const step = TTT_STEPS[i]!;
  const [g, setG] = useState<ttt.TicTacToe>(() => step.start());
  const moved = g.last !== null;
  const done = !step.pick || moved;
  const go = (n: number) => { setI(n); setG(TTT_STEPS[n]!.start()); };

  return (
    <main className="screen dark draughts-theme" aria-label={t('ludo.learn')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onDone}>{t('common.back')}</button>
        <h1>{t('ludo.learn')}</h1>
        <span aria-hidden="true" style={{ minWidth: 60 }}>{i + 1}/{TTT_STEPS.length}</span>
      </header>
      <p className="lg-status" role="status" aria-live="polite" style={{ marginTop: 0 }}>{t(step.text)}</p>
      <TicTacToeBoard g={g} enabled={!done} allowed={step.pick} onPick={(c) => setG(ttt.play(g, c))} />
      {done && (
        <div className="lg-dock">
          <button className="btn orange" autoFocus onClick={() => (i + 1 < TTT_STEPS.length ? go(i + 1) : onDone())}>{i + 1 < TTT_STEPS.length ? t('ludo.next') : t('ludo.close')}</button>
        </div>
      )}
    </main>
  );
}
