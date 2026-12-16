'use client';

import { useState } from 'react';
import { draw, play, viewFor } from '@/lib/whot';
import type { Card, Shape, Whot } from '@/lib/whot';
import { defaultConfig } from '@/lib/whot-session';
import { useT } from '@/lib/use-t';
import { WhotTable } from './WhotTable';

type Key = Parameters<ReturnType<typeof useT>>[0];

let ids = 1;
const c = (shape: Card['shape'], n: number): Card => ({ id: ids++, shape, n });

/** A table set up by hand: the person holds `hand`, the other player three cards, and `top` is face up. */
function table(top: Card, hand: Card[]): Whot {
  return {
    players: 2, hands: [hand, [c('square', 1), c('star', 5), c('cross', 13)]], market: [c('circle', 4), c('triangle', 5), c('star', 2), c('cross', 2), c('square', 11)],
    pile: [top], turn: 0, want: null, pick: 0, pickN: null, winner: null, out: [false, false], seed: 1, last: null,
  };
}

type Step = { text: Key; kind: 'info' | 'play' | 'draw'; start: () => Whot };
const STEPS: Step[] = [
  { kind: 'info', text: 'whot.l.intro', start: () => table(c('circle', 12), [c('circle', 3), c('triangle', 10), c('cross', 7)]) },
  { kind: 'play', text: 'whot.l.match', start: () => table(c('circle', 12), [c('circle', 3), c('triangle', 10), c('cross', 7)]) },
  { kind: 'draw', text: 'whot.l.pick', start: () => table(c('square', 10), [c('circle', 3), c('triangle', 4), c('star', 7)]) },
  { kind: 'play', text: 'whot.l.two', start: () => table(c('triangle', 11), [c('triangle', 2), c('circle', 13), c('cross', 10)]) },
  { kind: 'play', text: 'whot.l.whot', start: () => table(c('star', 3), [c('whot', 20), c('circle', 12), c('cross', 13)]) },
  { kind: 'info', text: 'whot.l.done', start: () => table(c('star', 3), [c('circle', 12), c('cross', 13)]) },
];

/** A short guided first game: fixed hands, and each step asks for one tap. */
export function WhotTutorial({ onDone }: { onDone: () => void }) {
  const t = useT();
  const [i, setI] = useState(0);
  const step = STEPS[i]!;
  const [g, setG] = useState<Whot>(() => step.start());
  const [done, setDone] = useState(step.kind === 'info');
  const [hint, setHint] = useState(false);
  const names = [t('ludo.you'), defaultConfig()[1]!.name];

  const go = (n: number) => { const s = STEPS[n]!; setI(n); setG(s.start()); setDone(s.kind === 'info'); setHint(false); };
  const act = (kind: 'play' | 'draw', next: () => Whot) => {
    if (done || step.kind !== kind) { setHint(!done); return; }
    setG(next()); setDone(true); setHint(false);
  };

  return (
    <main className="screen dark whot-theme whot-screen" aria-label={t('ludo.learn')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onDone}>{t('common.back')}</button>
        <h1>{t('ludo.learn')}</h1>
        <span aria-hidden="true" style={{ minWidth: 60 }}>{i + 1}/{STEPS.length}</span>
      </header>
      <p className="lg-status" role="status" aria-live="polite">{hint ? t('whot.l.wrong') : t(step.text)}</p>
      <WhotTable v={viewFor(g, 0)} names={names} mine={!done && step.kind !== 'info'} t={t}
        onPlay={(card: number, want?: Shape) => act('play', () => play(g, card, want))} onDraw={() => act('draw', () => draw(g))} />
      {(done || step.kind === 'info') && (
        <div className="lg-dock">
          <button className="btn orange" autoFocus onClick={() => (i + 1 < STEPS.length ? go(i + 1) : onDone())}>{i + 1 < STEPS.length ? t('ludo.next') : t('ludo.close')}</button>
        </div>
      )}
    </main>
  );
}
