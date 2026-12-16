'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { botPick, draw, newGame, play, viewFor } from '@/lib/whot';
import type { Shape, Whot } from '@/lib/whot';
import { BOT_LEVELS, clearWhot, defaultConfig, loadWhot, saveWhot } from '@/lib/whot-session';
import type { WhotSeatConfig, WhotSession } from '@/lib/whot-session';
import { NAME_MAX, loadName, recordGame, saveName } from '@/lib/profile';
import { useT } from '@/lib/use-t';
import { useSettings } from '@/lib/use-settings';
import { WhotTable, whotStatus } from './WhotTable';

const BOT_MS = 900;
const PLAYER_COUNTS = [2, 3, 4] as const;
type T = ReturnType<typeof useT>;

const RULE_LINES = ['whot.r.match', 'whot.r.hold', 'whot.r.pick2', 'whot.r.pick3', 'whot.r.suspend', 'whot.r.market', 'whot.r.whot', 'whot.r.win'] as const;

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
    setScreen('play');
  };
  const resume = () => {
    if (!saved) return;
    setG(saved.g); setCfg(saved.cfg); setLevel(saved.level); setCount(saved.g.players); setId(saved.id);
    setScreen('play');
  };

  if (screen === 'loading') return <main className="screen light whot-theme" aria-busy="true" />;
  if (screen === 'setup') return <Setup cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} level={level} setLevel={setLevel} onStart={start} onContinue={saved ? resume : null} t={t} />;

  const names = g.hands.map((_, i) => name(i));
  const v = viewFor(g, 0);
  const closed = g.winner !== null && g.market.length === 0 && g.last?.kind === 'draw' && g.last.n === 0;
  const status = whotStatus(v, names, t, mine);

  return (
    <main className="screen dark whot-theme whot-screen" aria-label={t('whot.title')}>
      <header className="lg-top">
        <Link href="/" className="btn ghost small">{t('common.back')}</Link>
        <h1>{t('whot.title')}</h1>
        <button className="btn ghost small" onClick={() => { clearWhot(); setScreen('setup'); setSaved(null); }}>{t('ludo.new')}</button>
      </header>

      <div className="lg-tools"><button className="chip" onClick={() => setShowRules(true)}>{t('ludo.rules')}</button></div>

      <WhotTable v={v} names={names} mine={mine} t={t}
        onPlay={(card: number, want?: Shape) => setG((cur) => play(cur, card, want))} onDraw={() => setG((cur) => draw(cur))} />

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

