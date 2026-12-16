'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { SHAPES, WHOT, bestShape, botPick, canPlay, draw, newGame, play, topCard } from '@/lib/whot';
import type { Card, Shape, Whot } from '@/lib/whot';
import { BOT_LEVELS, clearWhot, defaultConfig, loadWhot, saveWhot } from '@/lib/whot-session';
import type { WhotSeatConfig, WhotSession } from '@/lib/whot-session';
import { NAME_MAX, loadName, recordGame, saveName } from '@/lib/profile';
import { useT } from '@/lib/use-t';
import { useSettings } from '@/lib/use-settings';

const BOT_MS = 900;
const PLAYER_COUNTS = [2, 3, 4] as const;
type T = ReturnType<typeof useT>;

export const GLYPH: Record<Shape, string> = { circle: '●', triangle: '▲', cross: '✚', square: '■', star: '★' };
const RULE_LINES = ['whot.r.match', 'whot.r.hold', 'whot.r.pick2', 'whot.r.pick3', 'whot.r.suspend', 'whot.r.market', 'whot.r.whot', 'whot.r.win'] as const;

const cardName = (c: Card, t: T): string => (c.shape === 'whot' ? t('whot.whotCard') : t('whot.card', { n: c.n, shape: t(`whot.shape.${c.shape}` as const) }));

/** One card, face up. A button when it can be tapped. */
export function CardFace({ card, t, playable = false, onTap, small = false }: { card: Card; t: T; playable?: boolean; onTap?: () => void; small?: boolean }) {
  const cls = `wcard${card.shape === 'whot' ? ' whot' : ` s-${card.shape}`}${playable ? ' can' : ''}${small ? ' small' : ''}`;
  const face = card.shape === 'whot'
    ? <><b>{card.n}</b><i aria-hidden="true">W</i></>
    : <><b>{card.n}</b><i aria-hidden="true">{GLYPH[card.shape]}</i></>;
  if (!onTap) return <span className={cls} role="img" aria-label={cardName(card, t)}>{face}</span>;
  return <button type="button" className={cls} disabled={!playable} aria-label={cardName(card, t)} onClick={onTap}>{face}</button>;
}

function Opponent({ g, seat, name, active, t }: { g: Whot; seat: number; name: string; active: boolean; t: T }) {
  const n = g.hands[seat]!.length;
  return (
    <div className={`lg-player wplayer${active ? ' active' : ''}`} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{n === 1 ? t('whot.cardOne') : t('whot.cardsN', { n })}</small></span>
      {n === 1 && g.winner === null && <em className="wlastcard">{t('whot.lastCard')}</em>}
    </div>
  );
}

function Setup({ cfg, setCfg, count, setCount, level, setLevel, onStart, onContinue, t }: {
  cfg: WhotSeatConfig[]; setCfg: (c: WhotSeatConfig[]) => void; count: number; setCount: (n: number) => void;
  level: BotLevel; setLevel: (l: BotLevel) => void; onStart: () => void; onContinue: (() => void) | null; t: T;
}) {
  return (
    <main className="screen light whot-theme" style={{ paddingTop: 28 }} aria-label={t('whot.title')}>
      <h1>{t('whot.title')}</h1>
      <div className="card" aria-label={t('whot.rulesTitle')}>
        <b style={{ fontSize: 14 }}>{t('whot.rulesTitle')}</b>
        <ul className="lg-rules">{RULE_LINES.map((k) => <li key={k}>{t(k)}</li>)}</ul>
      </div>
      <div className="btns" role="group" aria-label={t('ludo.playersN', { n: count })}>
        {PLAYER_COUNTS.map((n) => <button key={n} className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>{t('ludo.playersN', { n })}</button>)}
      </div>
      <div className="card">
        <div className="row">
          <input className="name-input" value={cfg[0]!.name} maxLength={NAME_MAX} placeholder={t('profile.yourName')} aria-label={t('ludo.nameOf', { n: 1 })}
            onChange={(e) => setCfg(cfg.map((c, i) => (i === 0 ? { name: e.target.value } : c)))} />
        </div>
        {cfg.slice(1, count).map((c, i) => <div className="row" key={i}><span>{c.name}</span></div>)}
      </div>
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('ludo.botLevel')}</b>
        <div className="lg-levels" role="group" aria-label={t('ludo.botLevel')}>
          {BOT_LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => setLevel(l)}>{t(`setup.${l}` as const)}</button>)}
        </div>
      </div>
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        {onContinue && <button className="btn orange" onClick={onContinue}>{t('ludo.continue')}</button>}
        <button className={onContinue ? 'btn ghost' : 'btn orange'} onClick={onStart}>{t('ludo.start')}</button>
        <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
      </div>
    </main>
  );
}

export default function WhotGame() {
  const t = useT();
  useSettings();
  const [screen, setScreen] = useState<'loading' | 'setup' | 'play'>('loading');
  const [saved, setSaved] = useState<WhotSession | null>(null);
  const [count, setCount] = useState(2);
  const [cfg, setCfg] = useState<WhotSeatConfig[]>(() => defaultConfig());
  const [level, setLevel] = useState<BotLevel>('balanced');
  const [g, setG] = useState<Whot>(() => newGame(2));
  const [id, setId] = useState(0);
  /** The Whot card the person tapped, while they choose the shape to ask for. */
  const [asking, setAsking] = useState<Card | null>(null);
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    const s = loadWhot();
    const mine = loadName().trim();
    setCfg(defaultConfig(mine));
    setSaved(s);
    setScreen('setup');
  }, []);

  const name = (s: number) => cfg[s]!.name.trim() || (s === 0 ? t('ludo.you') : defaultConfig()[s]!.name);
  const mine = screen === 'play' && g.winner === null && g.turn === 0;

  // The bots take their turns one after another, with a pause so the person can follow.
  useEffect(() => {
    if (screen !== 'play' || g.winner !== null || g.turn === 0) return;
    const timer = setTimeout(() => setG((cur) => (cur.winner === null && cur.turn !== 0 ? (() => { const a = botPick(cur, level); return a.type === 'play' ? play(cur, a.card, a.want) : draw(cur); })() : cur)), BOT_MS);
    return () => clearTimeout(timer);
  }, [screen, g, level]);

  useEffect(() => { if (screen === 'play') saveWhot({ id, g, cfg, level }); }, [screen, id, g, cfg, level]);
  useEffect(() => { if (screen === 'play' && g.winner !== null) recordGame(`whot:${id}`, g.winner === 0); }, [screen, g.winner, id]);

  const start = () => {
    const mineName = cfg[0]!.name.trim();
    if (mineName && mineName !== 'You') saveName(mineName);
    setG(newGame(count, Math.floor(Math.random() * 2 ** 31)));
    setId(Date.now());
    setAsking(null);
    setScreen('play');
  };
  const resume = () => {
    if (!saved) return;
    setG(saved.g); setCfg(saved.cfg); setLevel(saved.level); setCount(saved.g.players); setId(saved.id);
    setScreen('play');
  };

  const hand = g.hands[0]!;
  const sorted = useMemo(() => [...hand].sort((a, b) => (a.shape === b.shape ? a.n - b.n : a.shape < b.shape ? -1 : 1)), [hand]);

  if (screen === 'loading') return <main className="screen light whot-theme" aria-busy="true" />;
  if (screen === 'setup') return <Setup cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} level={level} setLevel={setLevel} onStart={start} onContinue={saved ? resume : null} t={t} />;

  const tap = (c: Card) => {
    if (!mine || !canPlay(g, c)) return;
    if (c.shape === 'whot') { setAsking(c); return; }
    setG(play(g, c.id));
  };
  const ask = (s: Shape) => { if (asking) { setG(play(g, asking.id, s)); setAsking(null); } };
  const pickMarket = () => { if (mine) setG(draw(g)); };

  const top = topCard(g);
  const closed = g.winner !== null && g.market.length === 0 && g.last?.kind === 'draw' && g.last.n === 0;
  const ev = g.last;
  let last = '';
  if (ev) {
    const who = name(ev.seat);
    if (ev.kind === 'play' && ev.card) last = ev.card.shape === 'whot' ? t('whot.ev.whot', { name: who, shape: t(`whot.shape.${ev.shape ?? 'circle'}` as const) }) : t('whot.ev.play', { name: who, card: cardName(ev.card, t) });
    else if (ev.kind === 'market') last = t('whot.ev.market', { name: who });
    else if (ev.kind === 'penalty') last = t('whot.ev.penalty', { name: who, n: ev.n ?? 0 });
    else if (ev.n !== 0) last = t('whot.ev.draw', { name: who });
  }
  const status = g.winner !== null ? t('whot.won', { name: name(g.winner) })
    : mine ? (g.pick > 0 ? t('whot.pickOwed', { num: g.pickN ?? 2, n: g.pick }) : t('whot.yourTurn'))
      : t('whot.thinking', { name: name(g.turn) });

  return (
    <main className="screen dark whot-theme whot-screen" aria-label={t('whot.title')}>
      <header className="lg-top">
        <Link href="/" className="btn ghost small">{t('common.back')}</Link>
        <h1>{t('whot.title')}</h1>
        <button className="btn ghost small" onClick={() => { clearWhot(); setScreen('setup'); setSaved(null); }}>{t('ludo.new')}</button>
      </header>

      <div className="lg-tools"><button className="chip" onClick={() => setShowRules(true)}>{t('ludo.rules')}</button></div>

      <div className="lg-row wopps">
        {g.hands.slice(1).map((_, i) => <Opponent key={i + 1} g={g} seat={i + 1} name={name(i + 1)} active={g.turn === i + 1 && g.winner === null} t={t} />)}
      </div>

      <div className="wtable">
        <button type="button" className="wmarket" disabled={!mine} aria-label={t('whot.marketAria', { n: g.market.length })} onClick={pickMarket}>
          <span aria-hidden="true">{g.market.length}</span>
          <small>{g.market.length === 0 ? t('whot.marketEmpty') : t('whot.market')}</small>
        </button>
        <div className="wpile">
          <CardFace card={top} t={t} />
          {g.want && <p className="wwant" role="status">{t('whot.want', { shape: `${GLYPH[g.want]} ${t(`whot.shape.${g.want}` as const)}` })}</p>}
          {g.pick > 0 && <p className="wowed" aria-hidden="true">+{g.pick}</p>}
        </div>
      </div>

      <p className="wlast" aria-live="polite">{last}</p>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>

      <div className={`whand${mine ? ' mine' : ''}`} role="group" aria-label={name(0)}>
        {sorted.map((c) => <CardFace key={c.id} card={c} t={t} playable={mine && canPlay(g, c)} onTap={() => tap(c)} />)}
      </div>

      {asking && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.ask')} onKeyDown={(e) => { if (e.key === 'Escape') setAsking(null); }}>
          <div className="inner">
            <h1>{t('whot.ask')}</h1>
            <div className="wshapes">
              {[bestShape(hand.filter((c) => c.id !== asking.id)), ...SHAPES.filter((s) => s !== bestShape(hand.filter((c) => c.id !== asking.id)))].map((s, i) => (
                <button key={s} className={`btn ${i === 0 ? 'orange' : 'ghost'}`} autoFocus={i === 0} onClick={() => ask(s)}>{GLYPH[s]} {t(`whot.shape.${s}` as const)}</button>
              ))}
            </div>
            <button className="btn ghost" onClick={() => setAsking(null)}>{t('common.cancel')}</button>
          </div>
        </div>
      )}

      {showRules && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.rulesTitle')}>
          <div className="inner" style={{ textAlign: 'left' }}>
            <h1>{t('whot.title')}</h1>
            <ul className="lg-rules">{RULE_LINES.map((k) => <li key={k}>{t(k)}</li>)}</ul>
            <button className="btn orange" autoFocus onClick={() => setShowRules(false)}>{t('ludo.close')}</button>
          </div>
        </div>
      )}

      {g.winner !== null && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            {closed && <p>{t('whot.closed')}</p>}
            <button className="btn orange" onClick={start}>{t('ludo.again')}</button>
            <button className="btn ghost" onClick={() => { clearWhot(); setScreen('setup'); setSaved(null); }}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}

export { WHOT };
