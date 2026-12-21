'use client';

import { useEffect, useMemo, useState } from 'react';
import { ELIMINATION_MIN_PLAYERS, MODES, SHAPES, bestShape, canPlayView, cleanRules, isGone, modeOf, score } from '@/lib/whot';
import type { Card, Mode, Shape, WhotRules, WhotView } from '@/lib/whot';
import { useT } from '@/lib/use-t';

type T = ReturnType<typeof useT>;

const BASE_RULES = ['whot.r.match', 'whot.r.hold', 'whot.r.pick2', 'whot.r.pick3', 'whot.r.suspend', 'whot.r.market', 'whot.r.whot', 'whot.r.noSpecialOut'] as const;
/** How a game is won, by mode: the rules line that goes after the card rules. */
const WIN_LINE = { classic: 'whot.r.win', knockout: 'whot.r.knockout', finish: 'whot.r.finish' } as const;
/** The rules to show: the classic lines (with the way the game is won), then one line for each house rule that is switched on. */
export function ruleLines(rules?: WhotRules) {
  const r = cleanRules(rules);
  // With "pass on" switched off, the Pick two line must not offer playing a 2 to pass it on.
  const base = BASE_RULES.map((k) => (k === 'whot.r.pick2' && !r.passOn ? 'whot.r.pick2NoPass' : k));
  return [...base, WIN_LINE[r.mode ?? 'classic'], ...houseOnlyLines(r)];
}
function houseOnlyLines(r: WhotRules) {
  return [...(r.passOn ? [] : (['whot.r.noPass'] as const)), ...(r.defend3 ? [] : (['whot.r.noDefend'] as const)), ...(r.replenish ? (['whot.r.replenish'] as const) : []), ...(r.lastCard ? (['whot.r.lastCard'] as const) : [])];
}
/** Only the lines for what differs from the classic game: a game mode and the house rules that are switched on (none for the classic game). */
export function houseRuleLines(rules?: WhotRules) {
  const r = cleanRules(rules);
  return [...(r.mode ? [WIN_LINE[r.mode]] : []), ...houseOnlyLines(r)];
}

/** `rules` set to a game mode (classic is the absence of one, as `cleanRules` has it). */
const withMode = (rules: WhotRules, mode: Mode): WhotRules => {
  const next = { ...rules };
  delete next.mode;
  return mode === 'classic' ? next : { ...next, mode };
};

const PLACES = ['whot.place.1', 'whot.place.2', 'whot.place.3', 'whot.place.4', 'whot.place.5', 'whot.place.6', 'whot.place.7', 'whot.place.8'] as const;
/** "1st", "2nd", ... for a place counted from 1. */
export const placeName = (place: number, t: T): string => t(PLACES[Math.min(Math.max(place, 1), PLACES.length) - 1]!);

/** The game mode and the house rules as switches, for the screen where a game is set up. */
export function RuleSwitches({ rules, players, onChange, t }: { rules: WhotRules; /** How many are playing: below the minimum for Knockout rounds and Finish order those two cannot be chosen. */ players: number; onChange: (r: WhotRules) => void; t: T }) {
  const few = players < ELIMINATION_MIN_PLAYERS;
  const mode = few ? 'classic' : modeOf(rules);
  return (
    <>
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('whot.mode')}</b>
        <div className="lg-levels" role="group" aria-label={t('whot.mode')}>
          {MODES.map((m) => <button key={m} className="chip" aria-pressed={mode === m} disabled={few && m !== 'classic'} onClick={() => onChange(withMode(rules, m))}>{t(`whot.mode.${m}` as const)}</button>)}
        </div>
        {few && <p className="sub">{t('whot.mode.needs3')}</p>}
      </div>
      <HouseSwitches rules={rules} onChange={onChange} t={t} />
    </>
  );
}

function HouseSwitches({ rules, onChange, t }: { rules: WhotRules; onChange: (r: WhotRules) => void; t: T }) {
  return (
    <div className="light-levels">
      <b style={{ fontSize: 14 }}>{t('whot.houseRules')}</b>
      <div className="lg-levels" role="group" aria-label={t('whot.houseRules')}>
        <button className="chip" aria-pressed={rules.passOn} onClick={() => onChange({ ...rules, passOn: !rules.passOn })}>{t('whot.rule.passOn')}</button>
        <button className="chip" aria-pressed={rules.defend3} onClick={() => onChange({ ...rules, defend3: !rules.defend3 })}>{t('whot.rule.defend3')}</button>
        <button className="chip" aria-pressed={rules.replenish} onClick={() => onChange({ ...rules, replenish: !rules.replenish })}>{t('whot.rule.replenish')}</button>
        <button className="chip" aria-pressed={rules.lastCard} onClick={() => onChange({ ...rules, lastCard: !rules.lastCard })}>{t('whot.rule.lastCard')}</button>
      </div>
    </div>
  );
}

export const GLYPH: Record<Shape, string> = { circle: '●', triangle: '▲', cross: '✚', square: '■', star: '★' };

export const cardName = (c: Card, t: T): string => (c.shape === 'whot' ? t('whot.whotCard') : t('whot.card', { n: c.n, shape: t(`whot.shape.${c.shape}` as const) }));

const SHAPE_PATH: Record<Shape, React.ReactNode> = {
  circle: <circle cx="12" cy="12" r="9.5" />,
  triangle: <polygon points="12,2.5 22.5,21 1.5,21" />,
  cross: <path d="M9 1.5h6v7.5h7.5v6H15v7.5H9V15H1.5V9H9z" />,
  square: <rect x="2.5" y="2.5" width="19" height="19" rx="1.5" />,
  star: <polygon points="12,1.5 15,8.6 22.5,9.3 16.8,14.3 18.6,21.8 12,17.9 5.4,21.8 7.2,14.3 1.5,9.3 9,8.6" />,
};

/** One of the five Whot! shapes, drawn as a solid mark in the card colour (so it looks the same on every phone, unlike a font glyph). */
export function ShapeIcon({ shape, className }: { shape: Shape; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">{SHAPE_PATH[shape]}</svg>;
}

/** One card, face up, in the classic Whot! style: cream card in a red frame, the number and a small shape in two corners, a big shape in the middle. */
export function CardFace({ card, t, playable = false, onTap, small = false }: { card: Card; t: T; playable?: boolean; onTap?: () => void; small?: boolean }) {
  const cls = `wcard${card.shape === 'whot' ? ' whot' : ` s-${card.shape}`}${playable ? ' can' : ''}${small ? ' small' : ''}`;
  const corner = (
    <span className="wc-corner" aria-hidden="true"><b>{card.n}</b>{card.shape !== 'whot' && <ShapeIcon shape={card.shape} />}</span>
  );
  const face = (
    <>
      {corner}
      {card.shape === 'whot' ? <span className="wc-word" aria-hidden="true">WHOT</span> : <ShapeIcon shape={card.shape} className="wc-mid" />}
      <span className="wc-corner flip" aria-hidden="true"><b>{card.n}</b>{card.shape !== 'whot' && <ShapeIcon shape={card.shape} />}</span>
    </>
  );
  if (!onTap) return <span className={cls} role="img" aria-label={cardName(card, t)}>{face}</span>;
  return <button type="button" className={cls} disabled={!playable} aria-label={cardName(card, t)} onClick={onTap}>{face}</button>;
}

/** `place` is the place (from 1) of a player who has gone out in Finish order. Players knocked out, or who left, are not shown at all. */
function Opponent({ name, n, active, place, t }: { name: string; n: number; active: boolean; place?: number; t: T }) {
  const done = place !== undefined;
  const label = place !== undefined ? t('whot.finishedPlace', { place: placeName(place, t) }) : n === 1 ? t('whot.cardOne') : t('whot.cardsN', { n });
  return (
    <div className={`lg-player wplayer${active ? ' active' : ''}${done ? ' wout' : ''}`} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{label}</small></span>
      {n === 1 && !done && <em className="wlastcard">{t('whot.lastCard')}</em>}
    </div>
  );
}

/** What a player is shown next to their place when the game is over. */
function standingNote(v: WhotView, p: number, t: T): string {
  if (v.out[p]) return t('whot.out');
  const k = (v.knocked ?? []).indexOf(p);
  if (k >= 0) return t('whot.knockedRound', { n: k + 1 });
  const hand = v.hands?.[p];
  if (!hand) return '';
  return hand.length === 0 ? t('whot.wentOut') : t('whot.handTotal', { n: score(hand) });
}

/** The places from first to last, once the game is over (the same for every mode). */
export function Standings({ v, names, t }: { v: WhotView; names: string[]; t: T }) {
  if (!v.standings) return null;
  return (
    <ol className="wstandings" aria-label={t('whot.standings')}>
      {v.standings.map((p, i) => (
        <li key={p} className={p === v.seat ? 'me' : undefined} aria-current={p === v.seat ? 'true' : undefined}>
          <b className="wplace">{placeName(i + 1, t)}</b>
          <span className="wname">{names[p] ?? ''}</span>
          <small>{standingNote(v, p, t)}</small>
        </li>
      ))}
    </ol>
  );
}

/**
 * Knockout: the round that just ended, every hand, and who was knocked out. `children` is what comes after: a button to deal the
 * next round, or a note that it is coming.
 */
export function RoundSummary({ v, names, t, children }: { v: WhotView; names: string[]; t: T; children?: React.ReactNode }) {
  const r = v.roundEnd;
  if (!r) return null;
  const earlier = (v.knocked ?? []).slice(0, -1); // knocked out in rounds before this one
  const rows = names.map((_, p) => p).filter((p) => !v.out[p] && !earlier.includes(p)).sort((a, b) => (r.totals[a] ?? 0) - (r.totals[b] ?? 0) || a - b);
  return (
    <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.roundOver', { n: r.round })}>
      <div className="inner">
        <h1>{t('whot.roundOver', { n: r.round })}</h1>
        <p>{r.closed ? `${t('whot.closed')} ` : ''}{t('whot.roundWon', { name: names[r.winner] ?? '' })}</p>
        <ol className="wstandings">
          {rows.map((p) => (
            <li key={p} className={`${p === v.seat ? 'me' : ''}${p === r.eliminated ? ' knock' : ''}`.trim() || undefined}>
              <span className="wname">{names[p] ?? ''}</span>
              <small>{t('whot.handTotal', { n: r.totals[p] ?? 0 })}</small>
            </li>
          ))}
        </ol>
        <p role="status"><b>{t('whot.roundKnocked', { name: names[r.eliminated] ?? '', n: r.totals[r.eliminated] ?? 0 })}</b></p>
        {children}
      </div>
    </div>
  );
}

/** What just happened, in words: "Bisi played 5 circle". */
export function whotLast(v: WhotView, names: string[], t: T): string {
  const ev = v.last;
  if (!ev) return '';
  const what = whotMove(ev, names, t);
  const extra = ev.extra ? ` ${t('whot.ev.extra', { name: names[ev.seat] ?? '', n: ev.extra })}` : '';
  return ev.missed ? `${what}${extra} ${t('whot.ev.missed', { name: names[ev.seat] ?? '', n: ev.missed })}` : `${what}${extra}`;
}

function whotMove(ev: NonNullable<WhotView['last']>, names: string[], t: T): string {
  const name = names[ev.seat] ?? '';
  if (ev.kind === 'play' && ev.card) return ev.card.shape === 'whot' ? t('whot.ev.whot', { name, shape: t(`whot.shape.${ev.shape ?? 'circle'}` as const) }) : t('whot.ev.play', { name, card: cardName(ev.card, t) });
  if (ev.kind === 'market') return t('whot.ev.market', { name });
  if (ev.kind === 'penalty') return t('whot.ev.penalty', { name, n: ev.n ?? 0 });
  if (ev.kind === 'resign') return t('whot.ev.resign', { name });
  if (ev.kind === 'defend') return t('whot.ev.defend', { name });
  return ev.n !== 0 ? t('whot.ev.draw', { name }) : '';
}

export function whotStatus(v: WhotView, names: string[], t: T, mine: boolean): string {
  if (v.winner !== null) return t(modeOf(v.rules) === 'knockout' ? 'whot.champion' : 'whot.won', { name: names[v.winner] ?? '' });
  if (v.roundEnd) return t('whot.roundOver', { n: v.roundEnd.round });
  const placed = v.seat >= 0 ? (v.placed ?? []).indexOf(v.seat) : -1;
  if (placed >= 0) return t('whot.youPlaced', { place: placeName(placed + 1, t) });
  if (v.seat >= 0 && (v.knocked ?? []).includes(v.seat)) return t('whot.youKnocked');
  if (mine && v.pick > 0) {
    // Only offer passing it on when the rules let this card be played: a 2 on Pick two with "pass on", or a 5 on Pick three with "defend three" (on in the classic game).
    const r = cleanRules(v.rules);
    if (v.pickN === 5 && r.defend3) return t('whot.defendOwed', { n: v.pick });
    return v.pickN !== 5 && r.passOn ? t('whot.pickOwed', { num: v.pickN ?? 2, n: v.pick }) : t('whot.pickOwedNoPass', { n: v.pick });
  }
  if (mine) return t('whot.yourTurn');
  return t('whot.thinking', { name: names[v.turn] ?? '' });
}

/** The market and the played pile, the other players, and your own hand: the same for a game against bots and an online one. */
export function WhotTable({ v, names, mine, note, onPlay, onDraw, t }: {
  v: WhotView; names: string[]; mine: boolean; note?: string | null;
  onPlay: (card: number, want?: Shape, call?: boolean) => void; onDraw: () => void; t: T;
}) {
  /** The Whot card the person tapped, while they choose the shape to ask for. */
  const [asking, setAsking] = useState<Card | null>(null);
  /** "Last card!" is armed: it goes with the next play. Forgotten once the hand or the turn changes. */
  const [called, setCalled] = useState(false);
  useEffect(() => setCalled(false), [v.hand.length, v.turn]);
  const canCall = mine && v.hand.length === 2 && cleanRules(v.rules).lastCard;
  const send = (card: number, want?: Shape) => {
    if (canCall && called) onPlay(card, want, true);
    else if (want) onPlay(card, want);
    else onPlay(card);
  };
  const sorted = useMemo(() => [...v.hand].sort((a, b) => (a.shape === b.shape ? a.n - b.n : a.shape < b.shape ? -1 : 1)), [v.hand]);
  const tap = (c: Card) => {
    if (!mine || !canPlayView(v, c)) return;
    if (c.shape === 'whot') { setAsking(c); return; }
    send(c.id);
  };
  const best = asking ? bestShape(v.hand.filter((c) => c.id !== asking.id)) : 'circle';

  return (
    <>
      {modeOf(v.rules) === 'knockout'
        ? <p className="wround" role="status">{t('whot.roundN', { n: v.round ?? 1 })}</p>
        : <p className="wmode">{t(modeOf(v.rules) === 'finish' ? 'whot.top.finish' : 'whot.top.classic')}</p>}
      <div className="lg-row wopps">
        {v.counts.map((n, p) => {
          if (p === v.seat) return null;
          if (v.out[p] === true || (v.knocked ?? []).includes(p)) return null; // knocked out, or gone: no longer at the table
          const place = (v.placed ?? []).indexOf(p);
          return <Opponent key={p} name={names[p] ?? ''} n={n} place={place >= 0 ? place + 1 : undefined} active={v.turn === p && v.winner === null && !v.roundEnd && !isGone(v, p)} t={t} />;
        })}
      </div>

      <div className="wtable">
        <button type="button" className="wmarket" disabled={!mine} aria-label={t('whot.marketAria', { n: v.marketN })} onClick={onDraw}>
          <span aria-hidden="true">{v.marketN}</span>
          <small>{v.marketN === 0 ? t('whot.marketEmpty') : t('whot.market')}</small>
        </button>
        <div className="wpile">
          <span className="wland" key={v.top.id}><CardFace card={v.top} t={t} /></span>
          {v.want && <p className="wwant" role="status">{t('whot.want', { shape: `${GLYPH[v.want]} ${t(`whot.shape.${v.want}` as const)}` })}</p>}
          {v.pick > 0 && <p className="wowed" aria-hidden="true">+{v.pick}</p>}
        </div>
      </div>

      <p className="wlast" aria-live="polite">{whotLast(v, names, t)}</p>
      <p className="lg-status" role="status" aria-live="polite">{note ?? whotStatus(v, names, t, mine)}</p>

      {canCall && <button type="button" className={`btn small wcall ${called ? 'orange' : 'ghost'}`} aria-pressed={called} onClick={() => setCalled(!called)}>{t('whot.lastCard')}</button>}

      <div className={`whand${mine ? ' mine' : ''}`} role="group" aria-label={names[v.seat] ?? ''}>
        {sorted.map((c) => <CardFace key={c.id} card={c} t={t} playable={mine && canPlayView(v, c)} onTap={() => tap(c)} />)}
      </div>
      {v.seat >= 0 && sorted.length > 0 && <p className="sub" data-testid="my-cards" style={{ textAlign: 'center', margin: '6px 0 0' }}>{sorted.length === 1 ? t('whot.cardOne') : t('whot.cardsN', { n: sorted.length })}</p>}

      {asking && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.ask')} onKeyDown={(e) => { if (e.key === 'Escape') setAsking(null); }}>
          <div className="inner">
            <h1>{t('whot.ask')}</h1>
            <div className="wshapes">
              {[best, ...SHAPES.filter((s) => s !== best)].map((s, i) => (
                <button key={s} className={`btn ${i === 0 ? 'orange' : 'ghost'}`} autoFocus={i === 0} onClick={() => { send(asking.id, s); setAsking(null); }}><ShapeIcon shape={s} className="wc-btn" /> {t(`whot.shape.${s}` as const)}</button>
              ))}
            </div>
            <button className="btn ghost" onClick={() => setAsking(null)}>{t('common.cancel')}</button>
          </div>
        </div>
      )}
    </>
  );
}
