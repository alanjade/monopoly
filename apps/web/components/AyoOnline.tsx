'use client';

import { ScoreLine, useMatchScore } from './MatchScore';
import { useEffect, useMemo, useState } from 'react';
import { ayo } from '@lagos/engine';
import { clockText, useCountdown } from '@/lib/countdown';
import type { RoomAyo } from '@/lib/online';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { AyoBoard, moveCue, sowFrames, useFrames } from './AyoBoard';
import type { Frame } from './AyoBoard';
import { RULES } from './AyoGame';
import { ResignDialog } from './DraughtsGame';

/** The room gives a person this long for each move. */
const MOVE_SECONDS = 60;

const same = (a: ayo.Ayo, b: ayo.Ayo) => a.turn === b.turn && a.last === b.last && a.pits.join() === b.pits.join() && a.store.join() === b.store.join();

/** The seeds to drop to get from `a` to `b`, when `b` is one move on from `a`. After a reconnect or rematch there are none. */
function between(a: ayo.Ayo, b: ayo.Ayo): Frame[] {
  if (b.last === null || !ayo.legalMoves(a).includes(b.last)) return [];
  const next = ayo.play(a, b.last);
  return same(next, b) ? sowFrames(a, b.last) : [];
}

/** Holds the drops still to play. A move that arrives while another is dropping waits its turn. */
function useRoomSowing(g: ayo.Ayo, still: boolean): [Frame[], (f: Frame[]) => void] {
  const [s, setS] = useState<{ g: ayo.Ayo; frames: Frame[] }>({ g, frames: [] });
  if (s.g !== g) {
    // The room also resends an unchanged board (someone dropped or came back): leave the drops running then.
    const unchanged = same(s.g, g);
    const drops = unchanged || still ? [] : between(s.g, g);
    setS({ g, frames: unchanged ? s.frames : drops.length ? [...s.frames, ...drops] : [] });
  }
  return [s.frames, (frames) => setS((x) => ({ ...x, frames }))];
}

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

/** An online Ayò game. The room owns the rules and the clock. Your row is always at the bottom. */
export default function AyoOnline({ room, me, problem, onMove, onRematch, onTakeBack, onBot, onResign, onLeave }: {
  room: RoomAyo; me: number; problem: string | null;
  onMove: (pit: number) => void; onRematch: () => void; onTakeBack: () => void; onBot: (id: number) => void;
  onResign: () => void; onLeave: () => void;
}) {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const { g, seats } = room;
  const mySide = (seats.findIndex((s) => s.id === me) === 1 ? 1 : 0) as ayo.Side;
  const other = (1 - mySide) as ayo.Side;
  const [frames, setFrames] = useRoomSowing(g, prefs.reduceMotion);
  useFrames(g, frames, setFrames);
  const busy = frames.length > 0;
  const over = g.winner !== null || g.draw;
  const score = useMatchScore(true, over, g.winner === null ? null : seats[g.winner]?.id ?? null);
  const botMe = !!seats[mySide]?.bot;
  const mine = !over && !busy && g.turn === mySide && !botMe;
  const name = (side: ayo.Side) => seats[side]?.name || `${t('ayo.player')} ${side + 1}`;
  const [resigning, setResigning] = useState(false);

  // With Reduce motion on there are no drops, so the sound plays as the move lands.
  useEffect(() => {
    if (prefs.reduceMotion && g.last !== null) moveCue(g);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.pits.join()]);

  const onClock = !over && !seats[g.turn]?.bot && seats[g.turn]?.connected !== false;
  const left = useCountdown(MOVE_SECONDS, `${g.turn}:${g.last}:${g.pits.join()}`, onClock, () => {});

  // Hold times arrive as "ms left"; count down from when they arrived so a wrong phone clock does not matter.
  const awayUntil = useMemo(() => {
    const s = seats[other];
    return s && !s.connected && !s.bot && s.holdLeft !== null ? Date.now() + s.holdLeft : null;
  }, [seats, other]);

  const mover = (busy ? 1 - g.turn : g.turn) as ayo.Side;
  const result = g.winner !== null ? t('draughts.wins', { name: name(g.winner) }) : t('draughts.draw');
  const status = busy ? t('draughts.turnOf', { name: name(mover) }) : over ? result : problem ?? (mine ? t('draughts.yourTurn') : t('draughts.thinking', { name: name(g.turn) }));
  const asked = !!seats[other] && room.rematch.includes(seats[other]!.id);

  return (
    <main className="screen dark draughts-theme" aria-label={t('ayo.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onLeave}>{t('draughts.leave')}</button>
        <h1>{t('ayo.title')}</h1>
        <span style={{ width: 80 }} aria-hidden="true" />
      </header>
      <div className="lg-tools">
        {!over && <button className="chip" onClick={() => setResigning(true)}>{t('draughts.resign')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>

      <AyoBoard g={g} frame={frames[0]} legal={mine ? ayo.legalMoves(g) : []} onPick={onMove} names={[name(0), name(1)]} active={busy || !over ? mover : null} bottom={mySide} />

      <ScoreLine score={score} players={([0, 1] as const).map((s) => ({ id: seats[s]?.id ?? s, name: name(s) }))} />
      <p className="lg-status" role="status" aria-live="polite">{status}</p>
      {onClock && !busy && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.clock', { name: name(g.turn), time: clockText(left) })}</p>}
      {botMe && !over && <button className="btn orange" onClick={onTakeBack}>{t('draughts.takeBack')}</button>}
      {awayUntil !== null && !over && <AwayNotice name={name(other)} until={awayUntil} isHost={room.hostId === me} onBot={() => onBot(seats[other]!.id)} t={t} />}

      {over && !busy && (
        <>
          {g.resigned && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.end.resigned')}</p>}
          {asked && <p className="rematch-note" role="status">{t('draughts.rematchAsked', { name: name(other) })}</p>}
          {room.rematch.includes(me)
            ? <button className="btn orange" disabled>{t('draughts.rematchWait', { name: name(other) })}</button>
            : <button className="btn orange" onClick={onRematch}>{t('draughts.rematch')}</button>}
        </>
      )}
      <details className="card" style={{ color: '#2A1A0E' }}><summary>{t('draughts.rules')}</summary><ul className="lg-rules">{RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul></details>

      {resigning && !over && <ResignDialog onYes={() => { setResigning(false); onResign(); }} onNo={() => setResigning(false)} t={t} />}
    </main>
  );
}
