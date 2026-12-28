'use client';

import { ScoreLine, useMatchScore } from './MatchScore';
import { useEffect, useMemo, useRef, useState } from 'react';
import { legalSteps, movablePieces, mustCapture, squareName } from '@/lib/draughts';
import type { Side } from '@/lib/draughts';
import { clockText, useCountdown } from '@/lib/countdown';
import type { RoomDraughts } from '@/lib/online';
import { playCue } from '@/lib/sound';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { DraughtsBoard } from './DraughtsBoard';
import { PlayerPill, ResignDialog, RulesDialog, colourKey } from './DraughtsGame';

/** The room gives a person this long for each step; the bar here counts down from when the step arrived. */
const MOVE_SECONDS = 60;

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

/**
 * An online Draughts game. The room owns the rules and the clock; this shows what it sends and sends back one step at a
 * time. You always sit at the bottom, whichever colour the room gave you.
 */
export default function DraughtsOnline({ room, me, problem, onMove, onRematch, onTakeBack, onBot, onResign, onLeave }: {
  room: RoomDraughts; me: number; problem: string | null;
  onMove: (step: { from: number; to: number }) => void; onRematch?: () => void; onTakeBack: () => void; onBot: (id: number) => void;
  onResign: () => void; onLeave: () => void;
}) {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const { g, seats } = room;
  const index = seats.findIndex((s) => s.id === me);
  const mySide = (index === 1 ? 1 : 0) as Side;
  const other = (1 - mySide) as Side;
  const over = g.winner !== null || g.draw;
  const score = useMatchScore(true, over, g.winner === null ? null : seats[g.winner]?.id ?? null);
  const botMe = !!seats[mySide]?.bot;
  const mine = !over && g.turn === mySide && !botMe;
  const name = (side: Side) => seats[side]?.name || t(colourKey(side));

  const [selected, setSelected] = useState<number | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [showOver, setShowOver] = useState(false);

  // The piece that has to move is already picked: the only one that can, or the one in the middle of a jump.
  useEffect(() => {
    if (!mine) { setSelected(null); return; }
    const m = movablePieces(g);
    setSelected(m.length === 1 ? m[0]! : null);
  }, [g, mine]);

  // A sound for each step that arrives, the other player's included. Not for the first sight of the board.
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const key = `${g.turns}:${g.chain ?? '-'}:${g.last.length}`;
    const was = seen.current; seen.current = key;
    if (was === null || was === key) return;
    const s = g.last[g.last.length - 1];
    if (s) playCue(over ? 'win' : s.over !== undefined ? 'cash' : 'hop');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g.turns, g.chain, g.last.length]);

  useEffect(() => {
    if (!over) { setShowOver(false); return; }
    const id = setTimeout(() => setShowOver(true), 700);
    return () => clearTimeout(id);
  }, [over]);

  const onClock = !over && !seats[g.turn]?.bot && seats[g.turn]?.connected !== false;
  const left = useCountdown(MOVE_SECONDS, `${g.turns}:${g.chain ?? '-'}:${g.last.length}`, onClock, () => {});

  // Hold times arrive as "ms left"; count down from when they arrived so a wrong phone clock does not matter.
  const awayUntil = useMemo(() => {
    const s = seats[other];
    return s && !s.connected && !s.bot && s.holdLeft !== null ? Date.now() + s.holdLeft : null;
  }, [seats, other]);

  const steps = legalSteps(g);
  const targets = mine && selected !== null ? steps.filter((s) => s.from === selected) : [];
  const onSquare = (i: number) => {
    if (!mine) return;
    const hit = targets.find((s) => s.to === i);
    if (hit) { setSelected(null); onMove({ from: hit.from, to: hit.to }); return; }
    if (movablePieces(g).includes(i)) setSelected((cur) => (cur === i ? null : i));
    else setSelected(null);
  };

  let status: string;
  if (g.winner !== null) status = t('draughts.wins', { name: name(g.winner) });
  else if (g.draw) status = t('draughts.draw');
  else if (problem) status = problem;
  else if (!mine) status = t('draughts.thinking', { name: name(g.turn) });
  else if (g.chain !== null) status = t('draughts.keepJumping');
  else if (mustCapture(g)) status = t('draughts.mustCapture');
  else status = t('draughts.yourTurn');

  const tag = (side: Side) => (seats[side]?.bot ? t('draughts.medium') : undefined);
  const away = (side: Side) => !!seats[side] && !seats[side]!.connected && !seats[side]!.bot;

  return (
    <main className="screen dark draughts-theme draughts-screen" aria-label={t('draughts.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onLeave}>{t('draughts.leave')}</button>
        <h1>{t('draughts.title')}</h1>
        <span style={{ width: 80 }} aria-hidden="true" />
      </header>

      <div className="lg-tools">
        <button className="chip" onClick={() => setShowRules(true)}>{t('draughts.rules')}</button>
        {!over && <button className="chip" onClick={() => setResigning(true)}>{t('draughts.resign')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>

      <div className={`lg-row${away(other) ? ' lg-away' : ''}`}><PlayerPill side={other} name={name(other)} g={g} t={t} tag={tag(other)} /></div>

      <div className="lg-board-wrap">
        <DraughtsBoard
          g={g} perspective={mySide} selected={mine ? selected : null} movable={mine ? movablePieces(g) : []} targets={targets} onSquare={onSquare}
          label={t('draughts.boardAria')}
          pieceLabel={(p, i) => t('draughts.pieceAria', { colour: t(colourKey(p.side)), kind: t(p.king ? 'draughts.king' : 'draughts.man'), square: squareName(i, Math.sqrt(g.board.length)) })}
          targetLabel={(s) => t(s.over !== undefined ? 'draughts.jumpTo' : 'draughts.moveTo', { square: squareName(s.to, Math.sqrt(g.board.length)) })}
        />
      </div>

      <div className={`lg-row${away(mySide) ? ' lg-away' : ''}`}><PlayerPill side={mySide} name={name(mySide)} g={g} t={t} tag={tag(mySide)} /></div>

      <p className="lg-status" role="status" aria-live="polite">{status}</p>
      {onClock && <p className="lg-label" style={{ textAlign: 'center' }}>{t('draughts.clock', { name: name(g.turn), time: clockText(left) })}</p>}

      {botMe && !over && <button className="btn orange" onClick={onTakeBack}>{t('draughts.takeBack')}</button>}
      {awayUntil !== null && !over && <AwayNotice name={name(other)} until={awayUntil} isHost={room.hostId === me} onBot={() => onBot(seats[other]!.id)} t={t} />}

      {showRules && <RulesDialog onClose={() => setShowRules(false)} t={t} flying={!!g.flying} variants={g} />}
      {resigning && <ResignDialog onYes={() => { setResigning(false); onResign(); }} onNo={() => setResigning(false)} t={t} />}

      {over && showOver && (
        <div className="overlay draughts-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <ScoreLine score={score} players={([0, 1] as const).map((s) => ({ id: seats[s]?.id ?? s, name: name(s) }))} />
            {g.end !== 'none' && <p>{t(`draughts.end.${g.end}` as `draughts.end.${'wiped' | 'blocked' | 'resigned' | 'quiet'}`)}</p>}
            {onRematch && seats[other] && room.rematch.includes(seats[other]!.id) && <p className="rematch-note" role="status">{t('draughts.rematchAsked', { name: name(other) })}</p>}
            {onRematch && (room.rematch.includes(me)
              ? <button className="btn orange" disabled>{t('draughts.rematchWait', { name: name(other) })}</button>
              : <>
                  <button className="btn orange" autoFocus onClick={onRematch}>{t('draughts.rematch')}</button>
                </>)}
            <button className={onRematch ? 'btn ghost' : 'btn orange'} onClick={onLeave}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}
