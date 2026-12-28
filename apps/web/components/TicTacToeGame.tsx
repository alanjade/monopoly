'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { tictactoe as ttt } from '@lagos/engine';
import { NAME_MAX, loadName } from '@/lib/profile';
import { useT } from '@/lib/use-t';
import { trackStart } from '@/lib/analytics';
import { recordGame } from '@/lib/profile';
import { pushSoon } from '@/lib/cloud';
import { TicTacToeBoard } from './TicTacToeBoard';
import { TicTacToeTutorial } from './TicTacToeTutorial';
import { loadTicTacToe, saveTicTacToe } from '@/lib/tictactoe-session';
import type { TicTacToeSession } from '@/lib/tictactoe-session';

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
  const [resume, setResume] = useState<TicTacToeSession | null>(null);
  const [learning, setLearning] = useState(false);
  // Wins for X, wins for O and draws since Start game was pressed.
  const [score, setScore] = useState<[number, number, number]>([0, 0, 0]);
  const over = g.winner !== null || g.draw;
  const mine = playing && !over && (vs === 'two' || g.turn === 0);

  useEffect(() => {
    setResume(loadTicTacToe());
    const me = loadName();
    if (me) setNames((n) => [me, n[1]]);
  }, []);

  useEffect(() => {
    if (!playing || over || mine) return;
    const id = setTimeout(() => setG(ttt.play(g, ttt.botMove(g, level))), BOT_MS);
    return () => clearTimeout(id);
  }, [g, playing, over, mine, level]);

  useEffect(() => { if (playing) saveTicTacToe({ g, vs, level, names }); }, [g, playing, vs, level, names]);

  useEffect(() => {
    if (!playing || !over) return;
    const k = g.winner ?? 2;
    setScore((s) => s.map((n, i) => (i === k ? n + 1 : n)) as [number, number, number]);
  }, [playing, over]);

  // A finished game against the bot goes on the profile once.
  const gameKey = useRef('');
  useEffect(() => {
    if (!playing || !over || vs !== 'bot') return;
    gameKey.current ||= `tictactoe:${Date.now()}`;
    if (recordGame(gameKey.current, g.winner === 0, 'tictactoe')) pushSoon();
  }, [playing, over]);

  const start = () => { gameKey.current = ''; if (vs === 'bot') trackStart('tictactoe', { vs: 'bot', players: 2 }); setG(ttt.newGame(mode)); setPlaying(true); };
  const carryOn = (s: TicTacToeSession) => { gameKey.current = ''; setScore([0, 0, 0]); setG(s.g); setMode(s.g.mode); setVs(s.vs); setLevel(s.level); setNames(s.names); setPlaying(true); };
  const name = (side: ttt.Side) => names[side].trim() || MARKS[side];

  if (learning) return <TicTacToeTutorial onDone={() => setLearning(false)} />;

  if (!playing) {
    return (
      <main className="screen light draughts-theme" style={{ paddingTop: 28 }} aria-label={t('ttt.title')}>
        <h1>{t('ttt.title')}</h1>
        {resume && <button className="btn orange" onClick={() => carryOn(resume)}>{t('draughts.continue')}</button>}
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
          <button className="btn orange" onClick={() => { setScore([0, 0, 0]); start(); }}>{t('draughts.start')}</button>
          <button className="btn ghost" style={{ minHeight: 46 }} onClick={() => setLearning(true)}>{t('ludo.learn')}</button>
          <Link href="/online#tictactoe" className="btn ghost" style={{ minHeight: 46 }}>{t('draughts.online')}</Link>
          <Link href="/host?game=tictactoe" className="btn ghost" style={{ minHeight: 46 }}>{t('home.wifi')}</Link>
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
        <button className="btn ghost small" onClick={() => { setResume(loadTicTacToe()); setPlaying(false); }}>{t('common.back')}</button>
        <h1>{t('ttt.title')}</h1>
        <button className="btn ghost small" onClick={start}>{t('draughts.new')}</button>
      </header>
      <p style={{ textAlign: 'center', color: 'var(--cream)' }}>X {name(0)}: {score[0]} · O {name(1)}: {score[1]} · {t('ttt.draws')}: {score[2]}</p>
      <TicTacToeBoard g={g} enabled={mine} onPick={(i) => setG(ttt.play(g, i))} />
      <p className="lg-status" role="status" aria-live="polite">{status}</p>
      {over && <button className="btn orange" onClick={start}>{t('draughts.again')}</button>}
    </main>
  );
}
