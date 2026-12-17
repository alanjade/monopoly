'use client';

import { useState } from 'react';
import { loadName } from '@/lib/profile';
import { ayo } from '@lagos/engine';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { AyoBoard, moveCue, sowFrames, useFrames } from './AyoBoard';
import type { Frame } from './AyoBoard';

type Key = Parameters<ReturnType<typeof useT>>[0];

const position = (pits: number[], store: [number, number] = [0, 0]): ayo.Ayo => ({ ...ayo.newGame(), pits, store });

/** Each step asks for one turn from `house`; a step without one is only read. */
export const AYO_STEPS: { text: Key; house?: number; start: () => ayo.Ayo }[] = [
  { text: 'ayo.l.intro', start: () => ayo.newGame() },
  { text: 'ayo.l.sow', house: 2, start: () => ayo.newGame() },
  { text: 'ayo.l.capture', house: 5, start: () => position([0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 4]) },
  { text: 'ayo.l.chain', house: 5, start: () => position([0, 0, 0, 0, 0, 3, 1, 2, 1, 4, 0, 0]) },
  { text: 'ayo.l.feed', house: 5, start: () => position([2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0], [23, 22]) },
  { text: 'ayo.l.done', start: () => ayo.newGame() },
];

/** A short guided practice on hand-set boards. */
export function AyoTutorial({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [prefs] = useSettings();
  const [i, setI] = useState(0);
  const step = AYO_STEPS[i]!;
  const [g, setG] = useState<ayo.Ayo>(() => step.start());
  const [frames, setFrames] = useState<Frame[]>([]);
  useFrames(g, frames, setFrames);
  const busy = frames.length > 0;
  const moved = g.last !== null;
  const done = step.house === undefined || (moved && !busy);

  const go = (n: number) => { setI(n); setG(AYO_STEPS[n]!.start()); setFrames([]); };
  const pick = (pit: number) => {
    const next = ayo.play(g, pit);
    const drops = prefs.reduceMotion ? [] : sowFrames(g, pit);
    setFrames(drops);
    if (drops.length === 0) moveCue(next);
    setG(next);
  };

  return (
    <main className="screen dark draughts-theme" aria-label={t('ludo.learn')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onDone}>{t('common.back')}</button>
        <h1>{t('ludo.learn')}</h1>
        <span aria-hidden="true" style={{ minWidth: 60 }}>{i + 1}/{AYO_STEPS.length}</span>
      </header>
      <p className="lg-status" role="status" aria-live="polite" style={{ marginTop: 0 }}>{t(step.text)}</p>
      <AyoBoard g={g} frame={frames[0]} legal={!moved && step.house !== undefined ? [step.house] : []} onPick={pick} names={[loadName() || 'You', 'Bisi']} active={step.house === undefined ? null : 0} />
      {done && (
        <div className="lg-dock">
          <button className="btn orange" autoFocus onClick={() => (i + 1 < AYO_STEPS.length ? go(i + 1) : onDone())}>{i + 1 < AYO_STEPS.length ? t('ludo.next') : t('ludo.close')}</button>
        </div>
      )}
    </main>
  );
}
