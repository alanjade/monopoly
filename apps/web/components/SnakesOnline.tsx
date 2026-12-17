'use client';

import { useEffect, useMemo, useState } from 'react';
import { clockText, useCountdown } from '@/lib/countdown';
import type { RoomSnakes } from '@/lib/online';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { ResignDialog } from './DraughtsGame';
import { RULES } from './SnakesGame';
import { RollDie } from './RollDie';
import { SEAT_COLORS, SnakesBoard } from './SnakesBoard';

/** The room gives a person this long to roll. */
const ROLL_SECONDS = 30;

/** Shown while a player's seat is held for them to come back. */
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

/** An online Snakes and Ladders game. The room rolls the die; you only ask for the roll on your turn. */
export default function SnakesOnline({ room, me, problem, onRoll, onRematch, onBot, onResign, onLeave }: {
  room: RoomSnakes; me: number; problem: string | null;
  onRoll: () => void; onRematch: () => void; onBot: (id: number) => void; onResign: () => void; onLeave: () => void;
}) {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const { g, seats } = room;
  const mySeat = seats.findIndex((s) => s.id === me);
  const over = g.winner !== null;
  const out = (i: number) => !!g.out?.[i];
  const name = (i: number) => seats[i]?.name || `${t('ayo.player')} ${i + 1}`;
  const [resigning, setResigning] = useState(false);

  const mine = !over && g.turn === mySeat && !out(mySeat);
  const onClock = !over && !seats[g.turn]?.bot && seats[g.turn]?.connected !== false;
  const left = useCountdown(ROLL_SECONDS, `${g.turn}:${g.pos.join()}:${g.last?.die ?? 0}`, onClock, () => {});

  // Hold times arrive as "ms left"; count down from when they arrived so a wrong phone clock does not matter.
  const away = useMemo(() => {
    for (let i = 0; i < seats.length; i++) {
      const s = seats[i]!;
      if (i !== mySeat && !out(i) && !s.connected && !s.bot && s.holdLeft !== null) return { i, until: Date.now() + s.holdLeft };
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seats, g.out]);

  const last = g.last;
  const status = over ? t('whot.won', { name: name(g.winner!) }) : problem ?? (mine ? t('draughts.yourTurn') : t('snakes.turn', { name: name(g.turn) }));
  const stayers = seats.filter((s, i) => !out(i) && s.id !== me);
  const asked = stayers.filter((s) => !s.bot && room.rematch.includes(s.id));
  const iAsked = room.rematch.includes(me);

  return (
    <main className="screen light" aria-label={t('snakes.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onLeave}>{t('draughts.leave')}</button>
        <h1>{t('snakes.title')}</h1>
        <span style={{ width: 80 }} aria-hidden="true" />
      </header>
      <div className="lg-tools">
        {!over && !out(mySeat) && <button className="chip" onClick={() => setResigning(true)}>{t('draughts.resign')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>
      <ul className="btns" style={{ listStyle: 'none', padding: 0, flexWrap: 'wrap' }}>
        {g.pos.map((p, i) => (
          <li key={i} style={{ fontWeight: g.turn === i ? 700 : 400, opacity: out(i) ? 0.45 : 1 }}>
            <span aria-hidden="true" style={{ color: SEAT_COLORS[i] }}>● </span>{name(i)}{i === mySeat ? ' ★' : ''}: {p}
          </li>
        ))}
      </ul>
      <SnakesBoard pos={g.pos} label={g.pos.map((p, i) => `${name(i)}: ${p}`).join(', ')} />
      <RollDie value={last?.die ?? 0} rollKey={`${g.pos.join()}:${last?.seat ?? ''}:${last?.die ?? 0}`} label={last ? t('snakes.dieAria', { n: last.die }) : t('snakes.roll')} />
      <p className="lg-status" role="status" aria-live="polite">
        {last && `${t(`snakes.ev.${last.kind}` as const, { name: name(last.seat), die: last.die, to: last.to })} `}{status}
      </p>
      {onClock && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.clock', { name: name(g.turn), time: clockText(left) })}</p>}
      {!over && <button className="btn orange" disabled={!mine} onClick={onRoll}>{t('snakes.roll')}</button>}
      {away && !over && <AwayNotice name={name(away.i)} until={away.until} isHost={room.hostId === me} onBot={() => onBot(seats[away.i]!.id)} t={t} />}

      {over && (
        <>
          {asked.length > 0 && <p className="rematch-note" role="status">{t(asked.length > 1 ? 'draughts.rematchAskedMany' : 'draughts.rematchAsked', { name: asked.map((s) => s.name).join(', ') })}</p>}
          {out(mySeat) ? null : iAsked
            ? <button className="btn orange" disabled>{t('draughts.rematchWait', { name: stayers.filter((s) => !s.bot && !room.rematch.includes(s.id)).map((s) => s.name).join(', ') || '…' })}</button>
            : <button className="btn orange" onClick={onRematch}>{t('draughts.rematch')}</button>}
        </>
      )}
      <details className="card" style={{ color: '#2A1A0E' }}><summary>{t('draughts.rules')}</summary><ul className="lg-rules">{RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul></details>

      {resigning && !over && <ResignDialog onYes={() => { setResigning(false); onResign(); }} onNo={() => setResigning(false)} t={t} />}
    </main>
  );
}
