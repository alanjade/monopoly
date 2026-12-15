'use client';

import { useState } from 'react';
import { isSafe, move, movable, newGame, roll, trackIndex } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';
import { useLudoWalk } from '@/lib/ludo-walk';
import { useT } from '@/lib/use-t';
import { Die } from './Dice';
import { LudoBoard } from './LudoBoard';

type T = ReturnType<typeof useT>;
type Key = Parameters<T>[0];

/** A flex game with two players: you are green, the opponent is red (seat 2). */
const base = (): Ludo => newGame(2, 1, 'flex');

/** Red's piece, placed where a roll of `by` from `at` will land green on it, on a cell that is not safe. */
function captureSetup(): { g: Ludo; die: number } {
  const die = 4;
  for (let at = 5; at < 40; at++) {
    const idx = trackIndex(0, at + die)!;
    if (isSafe('flex', idx)) continue;
    for (let p = 0; p <= 50; p++) {
      if (trackIndex(2, p) !== idx) continue;
      const g = base();
      g.pieces[0] = [at, -1, -1, -1];
      g.pieces[2] = [p, -1, -1, -1];
      return { g, die };
    }
  }
  return { g: base(), die };
}

type Step = { text: Key; kind: 'info' | 'roll' | 'tap'; start: () => Ludo; die?: number };
const STEPS: Step[] = [
  { kind: 'info', text: 'ludo.l.intro', start: base },
  { kind: 'roll', text: 'ludo.l.roll', start: base, die: 6 },
  { kind: 'tap', text: 'ludo.l.exit', start: base, die: 6 },
  { kind: 'roll', text: 'ludo.l.roll2', start: () => { const g = base(); g.pieces[0] = [0, -1, -1, -1]; return g; }, die: 4 },
  { kind: 'tap', text: 'ludo.l.move', start: () => { const g = base(); g.pieces[0] = [0, -1, -1, -1]; return g; }, die: 4 },
  { kind: 'roll', text: 'ludo.l.rollCap', start: () => captureSetup().g, die: 4 },
  { kind: 'tap', text: 'ludo.l.capture', start: () => captureSetup().g, die: 4 },
  { kind: 'info', text: 'ludo.l.done', start: base },
];

/** A short guided first game: a fixed board, the dice are chosen for you, and each step asks for one tap. */
export function LudoTutorial({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const step = STEPS[i]!;
  const [g, setG] = useState<Ludo>(() => step.start());
  const [done, setDone] = useState(step.kind === 'info');
  const { shown, walking } = useLudoWalk(g.pieces, g.hands);

  const go = (n: number) => { const s = STEPS[n]!; setI(n); setG(s.start()); setDone(s.kind === 'info'); };
  const rolled = g.dice !== null;
  const canTap = step.kind === 'tap' && !done && !walking;
  const glow = canTap ? movable(roll(g, step.die!, step.die!), step.die!) : [];
  // A tap step starts with the die already rolled, so the board shows what is about to be played.
  const live = step.kind === 'tap' && !done ? roll(g, step.die!, step.die!) : g;

  return (
    <main className="screen dark ludo-theme ludo-screen" aria-label={t('ludo.learn')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onDone}>{t('common.back')}</button>
        <h1>{t('ludo.learn')}</h1>
        <span aria-hidden="true" style={{ minWidth: 60 }}>{i + 1}/{STEPS.length}</span>
      </header>
      <p className="lg-status" role="status" aria-live="polite">{t(step.text)}</p>
      <div className={`lg-board-wrap${walking ? ' walking' : ''}`}>
        <LudoBoard
          pieces={shown} seats={g.seats} mode={g.mode} label={t('ludo.boardAria')} movable={glow}
          onPick={(p) => { if (!canTap) return; setG(move(live, { seat: p.seat, piece: p.piece, die: step.die! })); setDone(true); }}
        />
      </div>
      <div className="lg-dock">
        {step.kind === 'roll' && !rolled && (
          <button className="btn orange lg-roll" onClick={() => { setG(roll(g, step.die!, step.die!)); setDone(true); }}>{t('ludo.roll')}</button>
        )}
        {(rolled || step.kind === 'tap') && step.die && <span className="lg-dice"><span className="lg-die" aria-hidden="true"><Die n={step.die} /></span></span>}
        {done && !walking && (
          <button className="btn orange" autoFocus onClick={() => (i + 1 < STEPS.length ? go(i + 1) : onDone())}>{i + 1 < STEPS.length ? t('ludo.next') : t('ludo.close')}</button>
        )}
      </div>
    </main>
  );
}
