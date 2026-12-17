'use client';

import { useEffect, useMemo, useState } from 'react';
import { SHAPES, bestShape, canPlayView, cleanRules } from '@/lib/whot';
import type { Card, Shape, WhotRules, WhotView } from '@/lib/whot';
import { useT } from '@/lib/use-t';

type T = ReturnType<typeof useT>;

const BASE_RULES = ['whot.r.match', 'whot.r.hold', 'whot.r.pick2', 'whot.r.pick3', 'whot.r.suspend', 'whot.r.market', 'whot.r.whot', 'whot.r.noSpecialOut', 'whot.r.win'] as const;
/** The rules to show: the classic lines, then one line for each house rule that is switched on. */
export function ruleLines(rules?: WhotRules) { return [...BASE_RULES, ...houseRuleLines(rules)]; }
/** Only the lines for house rules that are switched on (none for the classic game). */
export function houseRuleLines(rules?: WhotRules) {
  const r = cleanRules(rules);
  return [...(r.passOn ? [] : (['whot.r.noPass'] as const)), ...(r.defend3 ? (['whot.r.defend3'] as const) : []), ...(r.replenish ? (['whot.r.replenish'] as const) : []), ...(r.lastCard ? (['whot.r.lastCard'] as const) : [])];
}

/** The house rules as switches, for the screen where a game is set up. */
export function RuleSwitches({ rules, onChange, t }: { rules: WhotRules; onChange: (r: WhotRules) => void; t: T }) {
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

function Opponent({ name, n, active, out, t }: { name: string; n: number; active: boolean; out: boolean; t: T }) {
  return (
    <div className={`lg-player wplayer${active ? ' active' : ''}${out ? ' wout' : ''}`} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{out ? t('whot.out') : n === 1 ? t('whot.cardOne') : t('whot.cardsN', { n })}</small></span>
      {n === 1 && !out && <em className="wlastcard">{t('whot.lastCard')}</em>}
    </div>
  );
}

/** What just happened, in words: "Bisi played 5 circle". */
export function whotLast(v: WhotView, names: string[], t: T): string {
  const ev = v.last;
  if (!ev) return '';
  const what = whotMove(ev, names, t);
  return ev.missed ? `${what} ${t('whot.ev.missed', { name: names[ev.seat] ?? '', n: ev.missed })}` : what;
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
  if (v.winner !== null) return t('whot.won', { name: names[v.winner] ?? '' });
  if (mine) return v.pick > 0 ? t('whot.pickOwed', { num: v.pickN ?? 2, n: v.pick }) : t('whot.yourTurn');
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
      <div className="lg-row wopps">
        {v.counts.map((n, p) => (p === v.seat ? null : <Opponent key={p} name={names[p] ?? ''} n={n} out={v.out[p] === true} active={v.turn === p && v.winner === null} t={t} />))}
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
