'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { tictactoe as ttt } from '@lagos/engine';
import { NAME_MAX, loadName } from '@/lib/profile';
import { useT } from '@/lib/use-t';

const BOT_MS = 600;
const LEVELS = ['easy', 'medium', 'hard'] as const;
const MARKS = ['X', 'O'] as const;

/** The person is X against the bot; with two people on one phone they take turns. */
export default function TicTacToeGame() {
  const t = useT();
  const [g, setG] = useState(() => ttt.newGame());
  const [mode, setMode] = useState<ttt.Mode>('classic');
  const [vs, setVs] = useState<'bot' | 'two'>('bot');
  const [level, setLevel] = useState<ttt.Level>('medium');
  const [names, setNames] = useState<[string, string]>(['You', 'Bisi']);
  const [playing, setPlaying] = useState(false);
  const over = g.winner !== null || g.draw;
  const mine = playing && !over && (vs === 'two' || g.turn === 0);

  useEffect(() => {
    const me = loadName();
    if (me) setNames((n) => [me, n[1]]);
  }, []);

  useEffect(() => {
    if (!playing || over || mine) return;
    const id = setTimeout(() => setG(ttt.play(g, ttt.botMove(g, level))), BOT_MS);
    return () => clearTimeout(id);
  }, [g, playing, over, mine, level]);

  const start = () => { setG(ttt.newGame(mode)); setPlaying(true); };
  const size = ttt.sizeOf(g.mode);
  const gone = ttt.fading(g);
  const name = (side: ttt.Side) => names[side].trim() || MARKS[side];

  if (!playing) {
    return (
      <main className="screen light draughts-theme" style={{ paddingTop: 28 }} aria-label={t('ttt.title')}>
        <h1>{t('ttt.title')}</h1>
        <div className="ttt-modes" role="group" aria-label={t('ttt.mode')}>
          {ttt.MODES.map((m) => <button key={m} className="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{t(`ttt.${m}` as const)}</button>)}
        </div>
        <p className="card">{t(`ttt.r.${mode}` as const)}</p>
        <div className="btns" role="group" aria-label={t('draughts.opponent')}>
          <button className="chip" aria-pressed={vs === 'bot'} onClick={() => setVs('bot')}>{t('draughts.vsBot')}</button>
          <button className="chip" aria-pressed={vs === 'two'} onClick={() => setVs('two')}>{t('draughts.vsTwo')}</button>
        </div>
        <div className="card">
          {([0, 1] as const).map((side) => (
            <div className="row" key={side}>
              <b>{MARKS[side]}</b>
              <input className="name-input" value={names[side]} maxLength={NAME_MAX} aria-label={MARKS[side]}
                onChange={(e) => setNames(side === 0 ? [e.target.value, names[1]] : [names[0], e.target.value])} />
            </div>
          ))}
        </div>
        {vs === 'bot' && (
          <div className="lg-levels" role="group" aria-label={t('draughts.level')}>
            {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>{t(`draughts.${l}` as const)}</button>)}
          </div>
        )}
        <div className="btns spacer" style={{ flexDirection: 'column' }}>
          <button className="btn orange" onClick={start}>{t('draughts.start')}</button>
          <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
        </div>
      </main>
    );
  }

  const status = g.winner !== null ? t('draughts.wins', { name: name(g.winner) }) : g.draw ? t('draughts.draw')
    : mine ? t('draughts.turnOf', { name: name(g.turn) }) : t('draughts.thinking', { name: name(g.turn) });
  return (
    <main className="screen dark draughts-theme" aria-label={t('ttt.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={() => setPlaying(false)}>{t('common.back')}</button>
        <h1>{t('ttt.title')}</h1>
        <button className="btn ghost small" onClick={start}>{t('draughts.new')}</button>
      </header>
      <div className={size === 5 ? 'ttt-board big' : 'ttt-board'}>
        {g.cells.map((c, i) => (
          <button key={i} className={`ttt-cell${g.line?.includes(i) ? ' win' : ''}${gone === i ? ' fading' : ''}`} disabled={!mine || c !== null}
            aria-label={`${i + 1}${c === null ? '' : ` ${MARKS[c]}`}`} onClick={() => setG(ttt.play(g, i))}>
            {c === null ? '' : MARKS[c]}
          </button>
        ))}
      </div>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>
      {over && <button className="btn orange" onClick={start}>{t('draughts.again')}</button>}
    </main>
  );
}
