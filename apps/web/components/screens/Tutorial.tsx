'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BOARD, createGame, reduce } from '@lagos/engine';
import type { Action, GameState } from '@lagos/engine';
import { Board } from '@/components/Board';
import { Dice } from '@/components/Dice';
import { naira } from '@/lib/geo';
import type { Key } from '@/lib/i18n';
import { playCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import { useWalk } from '@/lib/walk';

const MUSHIN = 1;
const OSHODI = 3;
const COLORS = ['#0B6B3A', '#D4468B'];

/** Roll a chosen pair through the real engine, by finding a seed that produces it. */
function rollFor(s: GameState, a: number, b: number): GameState {
  for (let rng = 1; rng < 5000; rng++) {
    const next = reduce({ ...s, rng }, { type: 'ROLL' });
    if (next.dice[0] === a && next.dice[1] === b) return next;
  }
  throw new Error(`no seed rolls ${a} and ${b}`);
}

const act = (action: Action) => (s: GameState) => reduce(s, action);

interface Step { text: Key; button: Key; apply?: (s: GameState) => GameState }

const STEPS: Step[] = [
  { text: 'tut.intro', button: 'tut.next' },
  { text: 'tut.doRoll', button: 'tut.roll', apply: (s) => rollFor(s, 1, 2) },
  { text: 'tut.doBuy', button: 'tut.buy', apply: act({ type: 'BUY' }) },
  { text: 'tut.doEnd', button: 'tut.end', apply: act({ type: 'END_TURN' }) },
  { text: 'tut.their', button: 'tut.theirRoll', apply: (s) => rollFor(s, 1, 2) },
  // Ending Bisi's turn also hands you the second brown street, so the next step can build.
  { text: 'tut.rent', button: 'tut.next', apply: (s) => { const n = reduce(s, { type: 'END_TURN' }); n.holdings[MUSHIN] = { owner: 0, houses: 0, mortgaged: false }; return n; } },
  { text: 'tut.doBuild', button: 'tut.build', apply: act({ type: 'BUILD', square: OSHODI }) },
  { text: 'tut.more', button: 'tut.next' },
  { text: 'tut.win', button: 'tut.play' },
];

/** A short guided first game: the real board and rules, with the dice chosen for you and one tap per step. */
export function TutorialPage() {
  const t = useT();
  const router = useRouter();
  const [n, setN] = useState(0);
  const [s, setS] = useState(() => createGame(['You', 'Bisi'], 1));
  const [rolls, setRolls] = useState(0);
  const { positions, moves, walking } = useWalk(s);
  const step = STEPS[n]!;
  const last = n === STEPS.length - 1;
  const done = () => router.push('/tycoon');

  const go = () => {
    if (last) { done(); return; }
    if (step.apply) {
      const next = step.apply(s);
      if (next.dice !== s.dice && (step.button === 'tut.roll' || step.button === 'tut.theirRoll')) { setRolls(rolls + 1); playCue('roll'); }
      setS(next);
    }
    setN(n + 1);
  };

  // Figures in the text come from the game itself, so they cannot drift from the rules.
  const vars = {
    street: BOARD[OSHODI]!.name, other: BOARD[MUSHIN]!.name, price: naira(BOARD[OSHODI]!.price!),
    paid: naira(1500 - s.players[1]!.cash),
  };

  return (
    <main className="screen dark" aria-label={t('home.howto')}>
      <p>{t('tut.quick', { n: n + 1, total: STEPS.length })}</p>
      {/* Held back while a token walks, so the text does not describe a landing before it happens. */}
      <div className="msg" role="status" aria-live="polite"><div className="new">{walking ? '…' : t(step.text, vars)}</div></div>
      <Board state={s} colors={COLORS} active={s.turn} positions={positions} moves={moves} decks>
        <Dice values={s.dice} rollKey={rolls} />
      </Board>
      <p style={{ textAlign: 'center' }}>{s.players.map((p, i) => `${i === 0 ? t('tut.you') : p.name} ${naira(p.cash)}`).join(' · ')}</p>
      <div className="btns spacer">
        {!last && <button className="btn ghost" onClick={done}>{t('tut.skip')}</button>}
        <button className="btn orange" disabled={walking} onClick={go}>{t(step.button)}</button>
      </div>
    </main>
  );
}
