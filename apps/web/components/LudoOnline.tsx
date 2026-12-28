'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { LAST_TRACK, RULES, barred, SEATS, autoMove, handOf, movable, options, stuck, sumMovable } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';
import type { RoomLudo } from '@/lib/online';
import { useLudoWalk } from '@/lib/ludo-walk';
import { playCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import { ScoreLine, useMatchScore } from './MatchScore';
import { Die } from './Dice';
import { LudoBoard } from './LudoBoard';
import type { Pick } from './LudoBoard';
import { PieceChooser, Player } from './LudoGame';

/** A pause before the only possible move is played, so the player sees the dice first. */
const AUTO_MS = 600;

/**
 * An online Ludo game. The room server owns the rules and the dice; this shows what it sends and sends back
 * "roll", "use die d on piece p" and "use both dice on piece p" on your turn.
 */
export default function LudoOnline({ room, me, problem, onRoll, onMove, onSum, onRematch, onLeave }: {
  room: RoomLudo; me: number; problem: string | null; onRoll: () => void;
  onMove: (step: { seat: number; piece: number; die: number }) => void; onSum: (p: { seat: number; piece: number }) => void; onLeave: () => void; onRematch: () => void;
}) {
  const t = useT();
  const { g, seats } = room;
  const { shown: onBoard, walking } = useLudoWalk(g.pieces, g.hands);
  // Room seats are in join order and so are the hands: the i-th player holds the i-th hand.
  const index = seats.findIndex((s) => s.id === me);
  const myHand = index >= 0 ? g.hands[index] ?? null : null;
  const nameOfHand = (i: number): string => seats[i]?.name ?? SEATS[g.hands[i]?.[0] ?? 0]!.name;
  const name = (seat: number) => nameOfHand(g.hands.findIndex((h) => h.includes(seat)));
  const nameOnBoard = (s: number) => (g.hands.some((h) => h.length > 1) ? `${name(s)} ${SEATS[s]!.name}` : name(s));

  // Kept by player id, because seats rotate on a rematch.
  const winnerId = g.winner === null ? null : seats[g.hands.findIndex((h) => h.includes(g.winner!))]?.id ?? null;
  const score = useMatchScore(true, g.winner !== null, winnerId);
  const asked = room.rematch.includes(me);
  const wanting = seats.filter((s) => s.id !== me && room.rematch.includes(s.id)).map((s) => s.name);
  const waitingOn = seats.filter((s) => s.id !== me && !s.bot && s.connected && !room.rematch.includes(s.id)).map((s) => s.name);
  const [rollKey, setRollKey] = useState(0);
  const [shown, setShown] = useState<number[]>(g.dice ?? [1, 1]);
  const [picked, setPicked] = useState<number | 'sum' | null>(null);
  const [choose, setChoose] = useState<Pick[] | null>(null);
  const lastKey = useRef(g.dice?.join('') ?? '');
  useEffect(() => {
    const key = g.dice?.join('') ?? '';
    if (g.dice && key !== lastKey.current) { setShown(g.dice); setRollKey((k) => k + 1); setPicked(null); playCue('roll'); }
    if (!g.dice) setPicked(null);
    lastKey.current = key;
  }, [g.dice]);

  const mine = myHand !== null && !walking && g.winner === null && myHand.includes(g.turn);
  const choices = useMemo(() => options(g), [g]);
  const both = useMemo(() => sumMovable(g), [g]);
  const useBoth = picked === 'sum' && both.length > 0;
  const die = useBoth ? null : choices.some((c) => c.die === picked) ? (picked as number) : (choices[0]?.die ?? null);

  const move1 = (p: Pick) => {
    if (!mine || (die === null && !useBoth)) return;
    if (useBoth) { setPicked(null); onSum({ seat: p.seat, piece: p.piece }); } else onMove({ seat: p.seat, piece: p.piece, die: die! });
  };

  // When only one piece can move, and it ends up in the same place however it is played, nobody has to tap.
  useEffect(() => {
    if (!mine || walking) return;
    const step = autoMove(g);
    if (!step) return;
    const id = setTimeout(() => onMove(step), AUTO_MS);
    return () => clearTimeout(id);
  }, [g, mine, walking]);

  useEffect(() => { if (choose && !(mine && g.dice !== null)) setChoose(null); }, [choose, mine, g.dice]);

  const who = name(g.turn);
  const sixText = t(RULES[g.mode].dice === 2 ? 'ludo.six' : 'ludo.sixOne');
  const atBarrier = RULES[g.mode].barrier && !g.lifted && g.caps[handOf(g, g.turn)[0]!] === 0 && handOf(g, g.turn).some((s) => g.pieces[s]!.includes(LAST_TRACK));
  let status: string;
  if (g.winner !== null) status = t('ludo.wins', { name: name(g.winner) });
  else if (stuck(g) && atBarrier) status = t('ludo.barrier');
  else if (stuck(g)) status = t(g.bonus ? 'ludo.noMoveAgain' : 'ludo.noMove');
  else if (g.event.kind === 'capture' && g.event.other !== undefined && g.dice === null) status = t(RULES[g.mode].captureGoesHome ? 'ludo.captureHome' : 'ludo.capture', { name: name(g.event.seat), other: name(g.event.other) });
  else if (mine && g.dice !== null) status = t('ludo.pick');
  else if (mine) status = g.event.kind === 'six' ? sixText : t('ludo.yourTurn');
  else status = problem ?? (g.event.kind === 'six' && g.dice === null ? sixText : t('ludo.thinking', { name: who }));

  const awayHands = g.hands.map((_, i) => i).filter((i) => seats[i] && !seats[i]!.connected && !seats[i]!.bot);
  const pill = (h: number[]) => {
    const i = g.hands.indexOf(h);
    return (
      <div key={h[0]} className={awayHands.includes(i) ? 'lg-away' : undefined}>
        <Player hand={h} g={g} name={nameOfHand(i)} bot={seats[i]?.bot ? 'balanced' : null} onTap={() => {}} t={t} />
      </div>
    );
  };

  return (
    <main className="screen dark ludo-theme ludo-screen" aria-label={t('ludo.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={onLeave}>{t('ludo.leave')}</button>
        <h1>{t('ludo.title')}</h1>
        <span style={{ width: 80 }} aria-hidden="true" />
      </header>

      <div className="lg-tools"><span className="lg-label">{t(`ludo.mode.${g.mode}` as const)}</span></div>

      <div className="lg-row lg-rowa">{g.hands.filter((h) => h[0] === 1 || h[0] === 2).map(pill)}</div>
      <div className={`lg-board-wrap${walking ? ' walking' : ''}`}>
        <LudoBoard
          pieces={onBoard} seats={g.seats} locked={g.seats.filter((x) => barred(g, x))} mode={g.mode} label={t('ludo.boardAria')}
          movable={!mine ? [] : useBoth ? both : die !== null ? movable(g, die) : []}
          onPick={move1} onChoose={setChoose} nameOf={nameOnBoard}
        />
      </div>
      <div className="lg-row lg-rowb">{g.hands.filter((h) => h[0] === 0 || h[0] === 3).map(pill)}</div>

      <div className="lg-dock">
        <div className="lg-dice" key={rollKey}>
          {(g.dice ?? shown.slice(0, RULES[g.mode].dice)).map((n, i) => {
            const used = g.dice !== null && (g.left.length === 0 || (g.left.length === 1 && (g.dice[0] === g.dice[1] ? i === 0 : n !== g.left[0])));
            const can = mine && !used && choices.some((c) => c.die === n);
            const on = can && n === die && (g.dice![0] !== g.dice![1] || g.left.length === 1 || i === 0);
            return (
              <button key={i} type="button" className={`lg-die${on ? ' on' : ''}${used ? ' used' : ''}`} disabled={!can}
                aria-pressed={can ? on : undefined} aria-label={t(used ? 'ludo.dieUsed' : 'ludo.dieAria', { n })} onClick={() => setPicked(n)}>
                <Die n={n} />
              </button>
            );
          })}
        </div>
        {mine && both.length > 0 && (
          <button type="button" className={`lg-sum${useBoth ? ' on' : ''}`} aria-pressed={useBoth} aria-label={t('ludo.sumAria', { n: g.left[0]! + g.left[1]! })} onClick={() => setPicked(useBoth ? null : 'sum')}>
            <small>{t('ludo.sum')}</small><b>{g.left[0]! + g.left[1]!}</b>
          </button>
        )}
        <button className="btn orange lg-roll" disabled={!mine || g.dice !== null} onClick={onRoll}>{t('ludo.roll')}</button>
      </div>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>

      {choose && <PieceChooser options={choose} g={g} nameOf={nameOnBoard} onPick={(p) => { setChoose(null); move1(p); }} onClose={() => setChoose(null)} t={t} />}

      {g.winner !== null && !walking && (
        <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <ScoreLine score={score} players={seats.map((s) => ({ id: s.id, name: s.name }))} />
            {wanting.length > 0 && !asked && <p className="rematch-note" role="status">{t(wanting.length > 1 ? 'draughts.rematchAskedMany' : 'draughts.rematchAsked', { name: wanting.join(', ') })}</p>}
            {index >= 0 && seats.length > 1 && (asked
              ? <button className="btn orange" disabled>{t('draughts.rematchWait', { name: waitingOn.join(', ') })}</button>
              : <button className="btn orange" onClick={onRematch}>{t('draughts.rematch')}</button>)}
            <button className="btn ghost" onClick={onLeave}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}
