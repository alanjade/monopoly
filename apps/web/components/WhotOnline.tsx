'use client';

import { ScoreLine, useMatchScore } from './MatchScore';
import { useEffect, useMemo, useState } from 'react';
import { isGone } from '@/lib/whot';
import type { Shape } from '@/lib/whot';
import { clockText, useCountdown } from '@/lib/countdown';
import type { RoomWhot } from '@/lib/online';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { RoundSummary, Standings, WhotTable, ruleLines, whotStatus } from './WhotTable';

/** The room gives a person this long for each move; the bar here counts down from when the move arrived. */
const MOVE_SECONDS = 45;

/** Shown while another player's seat is held for them to come back. */
function AwayNotice({ name, until, isHost, onBot, t }: { name: string; until: number; isHost: boolean; onBot: () => void; t: ReturnType<typeof useT> }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  return (
    <div className="card" role="status">
      <b>{t('offline.title', { name })}</b>
      <span className="sub">{t('offline.held', { time: clockText(Math.max(0, Math.ceil((until - now) / 1000))) })}</span>
      {isHost && <button className="btn orange small" onClick={onBot}>{t('offline.bot')}</button>}
    </div>
  );
}

/**
 * An online Whot! game. The room owns the rules, the shuffle and the clock, and sends each player only what they may see:
 * their own cards and how many the others hold. You always sit at the bottom.
 */
export default function WhotOnline({ room, me, problem, onPlay, onDraw, onRematch, onTakeBack, onBot, onResign, onLeave }: {
  room: RoomWhot; me: number; problem: string | null;
  onPlay: (card: number, want?: Shape) => void; onDraw: () => void; onRematch: () => void; onTakeBack: () => void; onBot: (id: number) => void;
  onResign: () => void; onLeave: () => void;
}) {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const { v, seats } = room;
  const names = seats.map((s) => s.name);
  const over = v.winner !== null;
  const score = useMatchScore(true, over, v.winner === null ? null : seats[v.winner]?.id ?? null);
  /** Knockout: a round has ended and the room is about to deal the next one. */
  const between = !over && !!v.roundEnd;
  const botMe = !!seats[v.seat]?.bot;
  const mine = !over && !between && v.turn === v.seat && !botMe;
  const [showRules, setShowRules] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [showOver, setShowOver] = useState(false);

  useEffect(() => {
    if (!over) { setShowOver(false); return; }
    const id = setTimeout(() => setShowOver(true), 700);
    return () => clearTimeout(id);
  }, [over]);

  const key = `${v.turn}:${v.pick}:${v.marketN}:${v.pileN}:${v.counts.join('.')}`;
  const onClock = !over && !between && !seats[v.turn]?.bot && seats[v.turn]?.connected !== false;
  const left = useCountdown(MOVE_SECONDS, key, onClock, () => {});

  // Hold times arrive as "ms left"; count down from when they arrived so a wrong phone clock does not matter.
  const awayUntil = useMemo(() => {
    const p = seats.findIndex((s, i) => i !== v.seat && !isGone(v, i) && !s.connected && !s.bot && s.holdLeft !== null);
    return p >= 0 ? { seat: p, at: Date.now() + seats[p]!.holdLeft! } : null;
  }, [seats, v]);

  const status = whotStatus(v, names, t, mine);
  const closed = over && v.last?.kind === 'draw' && v.last.n === 0;
  const asked = room.rematch.includes(me);
  /** The others who want to play again, by name. */
  const wanting = seats.filter((s) => s.id !== me && room.rematch.includes(s.id)).map((s) => s.name);
  const others = seats.filter((s, i) => i !== v.seat && !v.out[i] && !s.bot);

  return (
    <main className="screen dark whot-theme whot-screen" aria-label={t('whot.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onLeave}>{t('ludo.leave')}</button>
        <h1>{t('whot.title')}</h1>
        <span style={{ width: 80 }} aria-hidden="true" />
      </header>

      <div className="lg-tools">
        <button className="chip" onClick={() => setShowRules(true)}>{t('ludo.rules')}</button>
        {!over && !isGone(v, v.seat) && <button className="chip" onClick={() => setResigning(true)}>{t('ludo.resign')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>

      <WhotTable v={v} names={names} mine={mine} note={problem} onPlay={onPlay} onDraw={onDraw} t={t} />

      {onClock && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.clock', { name: names[v.turn] ?? '', time: clockText(left) })}</p>}
      {botMe && !over && <button className="btn orange" onClick={onTakeBack}>{t('draughts.takeBack')}</button>}
      {awayUntil && !over && <AwayNotice name={names[awayUntil.seat] ?? ''} until={awayUntil.at} isHost={room.hostId === me} onBot={() => onBot(seats[awayUntil.seat]!.id)} t={t} />}

      {showRules && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.rulesTitle')}>
          <div className="inner" style={{ textAlign: 'left' }}>
            <h1>{t('whot.title')}</h1>
            <ul className="lg-rules">{ruleLines(v.rules).map((k) => <li key={k}>{t(k)}</li>)}</ul>
            <button className="btn orange" autoFocus onClick={() => setShowRules(false)}>{t('ludo.close')}</button>
          </div>
        </div>
      )}

      {resigning && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('ludo.resign')} onKeyDown={(e) => { if (e.key === 'Escape') setResigning(false); }}>
          <div className="inner">
            <h1>{names[v.seat]}</h1>
            <p role="alert">{t('ludo.resignConfirm')}</p>
            <button className="btn orange" onClick={() => { setResigning(false); onResign(); }}>{t('ludo.resignYes')}</button>
            <button className="btn ghost" autoFocus onClick={() => setResigning(false)}>{t('pause.stay')}</button>
          </div>
        </div>
      )}

      {between && <RoundSummary v={v} names={names} t={t}><p className="sub" role="status">{t('whot.roundSoon')}</p></RoundSummary>}

      {over && showOver && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <ScoreLine score={score} players={seats.map((p) => ({ id: p.id, name: p.name }))} />
            {closed && <p>{t('whot.closed')}</p>}
            <Standings v={v} names={names} t={t} />
            {wanting.length > 0 && <p className="rematch-note" role="status">{t(wanting.length > 1 ? 'draughts.rematchAskedMany' : 'draughts.rematchAsked', { name: wanting.join(', ') })}</p>}
            {asked
              ? <button className="btn orange" disabled>{t('draughts.rematchWait', { name: others.find((s) => !room.rematch.includes(s.id))?.name ?? '' })}</button>
              : <>
                  <button className="btn orange" autoFocus onClick={onRematch}>{t('draughts.rematch')}</button>
                </>}
            <button className="btn ghost" onClick={onLeave}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}
