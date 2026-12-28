'use client';

import { useEffect, useMemo, useState } from 'react';
import type { tictactoe } from '@lagos/engine';
import { clockText, useCountdown } from '@/lib/countdown';
import type { RoomTicTacToe } from '@/lib/online';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { ResignDialog } from './DraughtsGame';
import { TicTacToeBoard } from './TicTacToeBoard';

/** The room gives a person this long for each move. */
const MOVE_SECONDS = 30;

/** Shown while the other player's seat is held for them to come back. */
function AwayNotice({ name, until, isHost, onBot, t }: { name: string; until: number; isHost: boolean; onBot: () => void; t: ReturnType<typeof useT> }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return (
    <div className="card dr-away" role="status">
      <b>{t('offline.title', { name })}</b>
      <span className="sub">{t('offline.held', { time: clockText(Math.max(0, Math.ceil((until - now) / 1000))) })}</span>
      {isHost && <button className="btn orange small" onClick={onBot}>{t('offline.bot')}</button>}
    </div>
  );
}

/** An online Tic-tac-toe game. The room owns the rules and the clock. You may be X or O. */
export default function TicTacToeOnline({ room, me, problem, onMove, onRematch, onTakeBack, onBot, onResign, onLeave }: {
  room: RoomTicTacToe; me: number; problem: string | null;
  onMove: (pit: number) => void; onRematch: () => void; onTakeBack: () => void; onBot: (id: number) => void;
  onResign: () => void; onLeave: () => void;
}) {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const { g, seats } = room;
  const mySide = (seats.findIndex((s) => s.id === me) === 1 ? 1 : 0) as tictactoe.Side;
  const other = (1 - mySide) as tictactoe.Side;
  const over = g.winner !== null || g.draw;
  const botMe = !!seats[mySide]?.bot;
  const mine = !over && g.turn === mySide && !botMe;
  const name = (side: tictactoe.Side) => seats[side]?.name || (side === 0 ? 'X' : 'O');
  const [resigning, setResigning] = useState(false);
  // Wins by player id (sides swap on a rematch) and draws, counted while this screen stays open.
  const [score, setScore] = useState<{ wins: Record<number, number>; draws: number }>({ wins: {}, draws: 0 });
  useEffect(() => {
    if (!over) return;
    const id = g.winner === null ? undefined : seats[g.winner]?.id;
    setScore((s) => (id === undefined ? { ...s, draws: s.draws + 1 } : { ...s, wins: { ...s.wins, [id]: (s.wins[id] ?? 0) + 1 } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);
  const won = (side: tictactoe.Side) => score.wins[seats[side]?.id ?? -1] ?? 0;

  const onClock = !over && !seats[g.turn]?.bot && seats[g.turn]?.connected !== false;
  const left = useCountdown(MOVE_SECONDS, `${g.turn}:${g.last}:${g.cells.join()}`, onClock, () => {});

  // Hold times arrive as "ms left"; count down from when they arrived so a wrong phone clock does not matter.
  const awayUntil = useMemo(() => {
    const s = seats[other];
    return s && !s.connected && !s.bot && s.holdLeft !== null ? Date.now() + s.holdLeft : null;
  }, [seats, other]);

  const result = g.winner !== null ? t('draughts.wins', { name: name(g.winner) }) : t('draughts.draw');
  const status = over ? result : problem ?? (mine ? t('draughts.yourTurn') : t('draughts.thinking', { name: name(g.turn) }));
  const asked = !!seats[other] && room.rematch.includes(seats[other]!.id);

  return (
    <main className="screen dark draughts-theme" aria-label={t('ttt.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onLeave}>{t('draughts.leave')}</button>
        <h1>{t('ttt.title')}</h1>
        <span style={{ width: 80 }} aria-hidden="true" />
      </header>
      <div className="lg-tools">
        {!over && <button className="chip" onClick={() => setResigning(true)}>{t('draughts.resign')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>

      <p style={{ textAlign: 'center', color: 'var(--cream)' }}>{t(`ttt.${g.mode}` as const)} · X {name(0)}: {won(0)} · O {name(1)}: {won(1)} · {t('ttt.draws')}: {score.draws}</p>
      <TicTacToeBoard g={g} enabled={mine} onPick={onMove} />

      <p className="lg-status" role="status" aria-live="polite">{status}</p>
      {onClock && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.clock', { name: name(g.turn), time: clockText(left) })}</p>}
      {botMe && !over && <button className="btn orange" onClick={onTakeBack}>{t('draughts.takeBack')}</button>}
      {awayUntil !== null && !over && <AwayNotice name={name(other)} until={awayUntil} isHost={room.hostId === me} onBot={() => onBot(seats[other]!.id)} t={t} />}

      {over && (
        <>
          {g.resigned && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.end.resigned')}</p>}
          {asked && <p className="rematch-note" role="status">{t('draughts.rematchAsked', { name: name(other) })}</p>}
          {room.rematch.includes(me)
            ? <button className="btn orange" disabled>{t('draughts.rematchWait', { name: name(other) })}</button>
            : <button className="btn orange" onClick={onRematch}>{t('draughts.rematch')}</button>}
        </>
      )}
      <details className="card" style={{ color: '#2A1A0E' }}><summary>{t('draughts.rules')}</summary><p>{t(`ttt.r.${g.mode}` as const)}</p></details>

      {resigning && !over && <ResignDialog onYes={() => { setResigning(false); onResign(); }} onNo={() => setResigning(false)} t={t} />}
    </main>
  );
}
