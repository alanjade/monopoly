'use client';

import { useState } from 'react';
import { movablePieces, legalSteps, newGame, play, squareName } from '@/lib/draughts';
import type { Draughts, Piece } from '@/lib/draughts';
import { playCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import { DraughtsBoard } from './DraughtsBoard';

type Key = Parameters<ReturnType<typeof useT>>[0];

const at = (name: string): number => (8 - Number(name[1])) * 8 + 'abcdefgh'.indexOf(name[0]!);

/** A classic board set up by hand, with Green (the learner) to move. */
function position(green: string[], gold: string[]): Draughts {
  const g = newGame();
  const board: (Piece | null)[] = g.board.map(() => null);
  [green, gold].forEach((list, side) => list.forEach((s) => {
    board[at(s)] = { id: side * 20 + at(s), side: side as 0 | 1, king: false };
  }));
  return { ...g, board };
}

const STEPS: { text: Key; info?: boolean; start: () => Draughts }[] = [
  { text: 'draughts.l.intro', info: true, start: () => newGame() },
  { text: 'draughts.l.move', start: () => position(['c3'], ['f6']) },
  { text: 'draughts.l.capture', start: () => position(['c3'], ['d4', 'h8']) },
  { text: 'draughts.l.chain', start: () => position(['c1'], ['d2', 'd4', 'h8']) },
  { text: 'draughts.l.crown', start: () => position(['c7'], ['h6']) },
  { text: 'draughts.l.done', info: true, start: () => newGame() },
];

/** A short guided practice: hand-set boards, and each step asks for one turn. Classic rules. */
export function DraughtsTutorial({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const step = STEPS[i]!;
  const [g, setG] = useState<Draughts>(() => step.start());
  const [picked, setPicked] = useState<number | null>(null);
  const done = !!step.info || g.turn !== 0 || g.winner !== null;
  const movable = done ? [] : movablePieces(g);
  // In the middle of a double jump the piece is already picked.
  const selected = done ? null : g.chain ?? picked;
  const targets = selected === null ? [] : legalSteps(g).filter((s) => s.from === selected);

  const go = (n: number) => { setI(n); setG(STEPS[n]!.start()); setPicked(null); };
  const onSquare = (square: number) => {
    const hit = targets.find((s) => s.to === square);
    if (hit) { setG(play(g, hit)); setPicked(null); playCue(hit.over !== undefined ? 'cash' : 'hop'); return; }
    setPicked(movable.includes(square) ? square : null);
  };

  return (
    <main className="screen dark draughts-theme draughts-screen" aria-label={t('ludo.learn')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onDone}>{t('common.back')}</button>
        <h1>{t('ludo.learn')}</h1>
        <span aria-hidden="true" style={{ minWidth: 60 }}>{i + 1}/{STEPS.length}</span>
      </header>
      <p className="lg-status" role="status" aria-live="polite" style={{ marginTop: 0 }}>{t(step.text)}</p>
      <div className="lg-board-wrap">
        <DraughtsBoard
          g={g} selected={selected} movable={movable} targets={targets} onSquare={done ? undefined : onSquare}
          label={t('draughts.boardAria')}
          pieceLabel={(p, s) => t('draughts.pieceAria', { colour: t(p.side === 0 ? 'draughts.green' : 'draughts.gold'), kind: t(p.king ? 'draughts.king' : 'draughts.man'), square: squareName(s) })}
          targetLabel={(s) => t(s.over !== undefined ? 'draughts.jumpTo' : 'draughts.moveTo', { square: squareName(s.to) })}
        />
      </div>
      {done && (
        <div className="lg-dock">
          <button className="btn orange" autoFocus onClick={() => (i + 1 < STEPS.length ? go(i + 1) : onDone())}>{i + 1 < STEPS.length ? t('ludo.next') : t('ludo.close')}</button>
        </div>
      )}
    </main>
  );
}
