'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { CLASSIC, botPick, draw, newGame, play, viewFor } from '@/lib/whot';
import type { Shape, Whot, WhotRules } from '@/lib/whot';
import { clockText, useCountdown } from '@/lib/countdown';
import { DEFAULT_MOVE_SECONDS, MOVE_CHOICES } from '@/lib/ludo-session';
import { BOT_LEVELS, clearWhot, defaultConfig, loadWhot, saveWhot } from '@/lib/whot-session';
import type { WhotSeatConfig, WhotSession } from '@/lib/whot-session';
import { NAME_MAX, loadName, recordGame, saveName } from '@/lib/profile';
import { pushSoon } from '@/lib/cloud';
import { playCue, whotCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import { useSettings } from '@/lib/use-settings';
import { RuleSwitches, WhotTable, ruleLines, whotStatus } from './WhotTable';
import { WhotTutorial } from './WhotTutorial';

const BOT_MS = 900;
const PLAYER_COUNTS = [2, 3, 4] as const;
type T = ReturnType<typeof useT>;


function Setup({ rules, setRules, cfg, setCfg, count, setCount, level, setLevel, moveSeconds, setMoveSeconds, onStart, onContinue, onLearn, t }: {
  cfg: WhotSeatConfig[]; setCfg: (c: WhotSeatConfig[]) => void; count: number; setCount: (n: number) => void;
  rules: WhotRules; setRules: (r: WhotRules) => void;
  level: BotLevel; setLevel: (l: BotLevel) => void; moveSeconds: number; setMoveSeconds: (s: number) => void;
  onStart: () => void; onContinue: (() => void) | null; onLearn: () => void; t: T;
}) {
  return (
    <main className="screen light whot-theme" style={{ paddingTop: 28 }} aria-label={t('whot.title')}>
      <h1>{t('whot.title')}</h1>
      <div className="card" aria-label={t('whot.rulesTitle')}>
        <b style={{ fontSize: 14 }}>{t('whot.rulesTitle')}</b>
        <ul className="lg-rules">{ruleLines(rules).map((k) => <li key={k}>{t(k)}</li>)}</ul>
      </div>
      <RuleSwitches rules={rules} onChange={setRules} t={t} />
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
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('opt.turnTime')}</b>
        <div className="lg-levels" role="group" aria-label={t('opt.turnTime')}>
          {MOVE_CHOICES.map((s) => <button key={s} className="chip" aria-pressed={moveSeconds === s} onClick={() => setMoveSeconds(s)}>{s ? `${s}s` : t('opt.off')}</button>)}
        </div>
      </div>
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        {onContinue && <button className="btn orange" onClick={onContinue}>{t('ludo.continue')}</button>}
        <button className={onContinue ? 'btn ghost' : 'btn orange'} onClick={onStart}>{t('ludo.start')}</button>
        <button className="btn ghost" style={{ minHeight: 46 }} onClick={onLearn}>{t('ludo.learn')}</button>
        <Link href="/online#whot" className="btn ghost" style={{ minHeight: 46 }}>{t('ludo.online')}</Link>
        <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
      </div>
    </main>
  );
}

export default function WhotGame() {
  const t = useT();
  useSettings();
  const [screen, setScreen] = useState<'loading' | 'setup' | 'play' | 'learn'>('loading');
  const [saved, setSaved] = useState<WhotSession | null>(null);
  const [count, setCount] = useState(2);
  const [cfg, setCfg] = useState<WhotSeatConfig[]>(() => defaultConfig());
  const [level, setLevel] = useState<BotLevel>('balanced');
  const [rules, setRules] = useState<WhotRules>(CLASSIC);
  /** Seconds the person has for each move before one is played for them; 0 for no limit. */
  const [moveSeconds, setMoveSeconds] = useState(DEFAULT_MOVE_SECONDS);
  /** Shown for a few seconds after a move was played for a person whose time ran out. */
  const [timeUp, setTimeUp] = useState<string | null>(null);
  const [g, setG] = useState<Whot>(() => newGame(2));
  const [id, setId] = useState(0);
  const [showRules, setShowRules] = useState(false);
  const prevG = useRef(g);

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
    const timer = setTimeout(() => setG((cur) => (cur.winner === null && cur.turn !== 0 ? (() => { const a = botPick(cur, level); return a.type === 'play' ? play(cur, a.card, a.want, a.call) : draw(cur); })() : cur)), BOT_MS);
    return () => clearTimeout(timer);
  }, [screen, g, level]);

  // A sound for each move on the table, the bots' as well as the person's.
  useEffect(() => {
    const cue = screen === 'play' ? whotCue(prevG.current, g) : null;
    prevG.current = g;
    if (cue) playCue(cue);
  }, [screen, g]);

  useEffect(() => { if (screen === 'play') saveWhot({ id, g, cfg, level, moveSeconds }); }, [screen, id, g, cfg, level, moveSeconds]);
  useEffect(() => { if (screen === 'play' && g.winner !== null && recordGame(`whot:${id}`, g.winner === 0, 'whot')) pushSoon(); }, [screen, g.winner, id]);

  const start = () => {
    const mineName = cfg[0]!.name.trim();
    if (mineName && mineName !== 'You') saveName(mineName);
    setG(newGame(count, Math.floor(Math.random() * 2 ** 31), rules));
    setTimeUp(null);
    setId(Date.now());
    setScreen('play');
  };
  const resume = () => {
    if (!saved) return;
    setG(saved.g); setCfg(saved.cfg); setLevel(saved.level); setMoveSeconds(saved.moveSeconds ?? DEFAULT_MOVE_SECONDS); setCount(saved.g.players); setId(saved.id);
    setScreen('play');
  };

  // The clock on the person's move. Out of time, the move is played for them the way a balanced bot would play it.
  const clock = useCountdown(moveSeconds, `${g.turn}:${g.pick}:${g.pile.length}:${g.market.length}:${g.hands[0]?.length ?? 0}`, moveSeconds > 0 && mine && !showRules, () => {
    setTimeUp(t('ludo.timeUp', { name: name(0) }));
    setTimeout(() => setTimeUp(null), 4000);
    setG((cur) => {
      if (cur.winner !== null || cur.turn !== 0) return cur;
      const a = botPick(cur, 'balanced');
      return a.type === 'play' ? play(cur, a.card, a.want, a.call) : draw(cur);
    });
  });

  if (screen === 'loading') return <main className="screen light whot-theme" aria-busy="true" />;
  if (screen === 'learn') return <WhotTutorial onDone={() => setScreen('setup')} />;
  if (screen === 'setup') return <Setup rules={rules} setRules={setRules} cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} level={level} setLevel={setLevel} moveSeconds={moveSeconds} setMoveSeconds={setMoveSeconds} onStart={start} onContinue={saved ? resume : null} onLearn={() => setScreen('learn')} t={t} />;

  const names = g.hands.map((_, i) => name(i));
  const v = viewFor(g, 0);
  const closed = g.winner !== null && g.last?.kind === 'draw' && g.last.n === 0;
  const status = whotStatus(v, names, t, mine);

  return (
    <main className="screen dark whot-theme whot-screen" aria-label={t('whot.title')}>
      <header className="lg-top">
        <Link href="/" className="btn ghost small">{t('common.back')}</Link>
        <h1>{t('whot.title')}</h1>
        <button className="btn ghost small" onClick={() => { clearWhot(); setScreen('setup'); setSaved(null); }}>{t('ludo.new')}</button>
      </header>

      <div className="lg-tools"><button className="chip" onClick={() => setShowRules(true)}>{t('ludo.rules')}</button></div>

      {moveSeconds > 0 && mine && (
        <div className={`lg-clock${clock <= 5 ? ' low' : ''}`}>
          <p role="timer" aria-label={t('ludo.clock', { name: name(0), time: clockText(clock) })}>{t('ludo.clock', { name: name(0), time: clockText(clock) })}</p>
          <div className="clockbar" aria-hidden="true"><span style={{ width: `${(clock / moveSeconds) * 100}%` }} /></div>
        </div>
      )}

      <WhotTable v={v} names={names} mine={mine} t={t} note={timeUp}
        onPlay={(card: number, want?: Shape, call?: boolean) => setG((cur) => play(cur, card, want, call))} onDraw={() => setG((cur) => draw(cur))} />

      {showRules && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.rulesTitle')}>
          <div className="inner" style={{ textAlign: 'left' }}>
            <h1>{t('whot.title')}</h1>
            <ul className="lg-rules">{ruleLines(g.rules).map((k) => <li key={k}>{t(k)}</li>)}</ul>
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

