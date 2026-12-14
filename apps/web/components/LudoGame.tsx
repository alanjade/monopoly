'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { HOME, SEATS, botPick, move, movable, newGame, pass, roll, stuck } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';
import { useT } from '@/lib/use-t';
import { Die } from './Dice';
import { LudoBoard } from './LudoBoard';

/** Seat 0 is you, the others are bots at the chosen level. The rules and bots are in the engine. */
const LEVELS: BotLevel[] = ['cautious', 'balanced', 'aggressive'];
const NAMES = ['You', 'Bisi', 'Emeka', 'Zainab'];
const BOT_MS = 750;
const STUCK_MS = 1100;

function Player({ seat, g, you, t }: { seat: number; g: Ludo; you: string; t: ReturnType<typeof useT> }) {
  const s = SEATS[seat]!;
  const name = seat === 0 ? you : NAMES[seat]!;
  const home = g.pieces[seat]!.filter((p) => p === HOME).length;
  const active = g.turn === seat && g.winner === null;
  return (
    <div className={`lg-player${active ? ' active' : ''}`} style={{ ['--seat' as string]: s.color }} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" aria-hidden="true">{name.slice(0, 1)}</span>
      <span className="lg-pname"><b>{name}</b><small>{t('ludo.homeCount', { n: home })}</small></span>
    </div>
  );
}

export default function LudoGame() {
  const t = useT();
  const [players, setPlayers] = useState(4);
  const [level, setLevel] = useState<BotLevel>('balanced');
  const [g, setG] = useState<Ludo>(() => newGame(4));
  const [rollKey, setRollKey] = useState(0);
  const [shown, setShown] = useState(1);
  const mine = g.turn === 0 && g.winner === null;
  const options = useMemo(() => movable(g), [g]);

  const doRoll = () => {
    const v = 1 + Math.floor(Math.random() * 6);
    setShown(v); setRollKey((k) => k + 1);
    setG((cur) => roll(cur, v));
  };

  // A bot rolls, then picks a piece; a roll nobody can use is shown briefly and passed.
  useEffect(() => {
    if (g.winner !== null) return;
    if (stuck(g)) { const id = setTimeout(() => setG((cur) => pass(cur)), STUCK_MS); return () => clearTimeout(id); }
    if (g.turn === 0) return;
    const id = setTimeout(() => {
      if (g.dice === null) doRoll(); else setG((cur) => move(cur, botPick(cur, level)));
    }, BOT_MS);
    return () => clearTimeout(id);
  }, [g, level]);

  const name = (s: number) => (s === 0 ? t('ludo.you') : NAMES[s]!);
  let status: string;
  if (g.winner !== null) status = t('ludo.wins', { name: name(g.winner) });
  else if (stuck(g)) status = t('ludo.noMove');
  else if (g.event.kind === 'capture' && g.event.other !== undefined && g.dice === null) status = t('ludo.capture', { name: name(g.event.seat), other: name(g.event.other) });
  else if (mine && g.dice !== null) status = t('ludo.pick');
  else if (mine) status = g.event.kind === 'six' ? t('ludo.six') : t('ludo.yourTurn');
  else status = g.event.kind === 'six' && g.dice === null ? t('ludo.six') : t('ludo.thinking', { name: name(g.turn) });

  const restart = (n = players) => { setPlayers(n); setG(newGame(n)); setShown(1); };

  return (
    <main className="screen dark ludo-screen" aria-label={t('ludo.title')}>
      <header className="lg-top">
        <Link href="/" className="btn ghost small">{t('common.back')}</Link>
        <h1>{t('ludo.title')}</h1>
        <button className="btn ghost small" onClick={() => restart()}>{t('ludo.new')}</button>
      </header>

      <div className="lg-levels" role="group" aria-label={t('ludo.botLevel')}>
        {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>{t(`setup.${l}` as const)}</button>)}
      </div>

      <div className="lg-row">{g.seats.filter((s) => s === 1 || s === 2).map((s) => <Player key={s} seat={s} g={g} you={t('ludo.you')} t={t} />)}</div>

      <div className="lg-board-wrap">
        <LudoBoard
          pieces={g.pieces}
          seats={g.seats}
          label={t('ludo.boardAria')}
          movable={mine ? options.map((piece) => ({ seat: 0, piece })) : []}
          onPick={({ piece }) => setG((cur) => (cur.turn === 0 ? move(cur, piece) : cur))}
          nameOf={name}
        />
      </div>

      <div className="lg-row">{g.seats.filter((s) => s === 0 || s === 3).map((s) => <Player key={s} seat={s} g={g} you={t('ludo.you')} t={t} />)}</div>

      <div className="lg-dock">
        <div className={`lg-die${g.dice !== null ? ' set' : ''}`} key={rollKey} role="img" aria-label={t('ludo.dieAria', { n: g.dice ?? shown })}>
          <Die n={g.dice ?? shown} />
        </div>
        <button className="btn orange lg-roll" disabled={!mine || g.dice !== null} onClick={doRoll}>{t('ludo.roll')}</button>
      </div>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>

      {g.winner !== null && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <button className="btn orange" onClick={() => restart()}>{t('ludo.again')}</button>
            <Link href="/" className="btn ghost">{t('common.back')}</Link>
          </div>
        </div>
      )}
    </main>
  );
}
