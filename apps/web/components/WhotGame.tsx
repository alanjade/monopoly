'use client';

import { ScoreLine, useMatchScore } from './MatchScore';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { CLASSIC, ELIMINATION_MIN_PLAYERS, active, botPick, draw, newGame, nextRound, play, viewFor } from '@/lib/whot';
import type { Shape, Whot, WhotRules } from '@/lib/whot';
import { clockText, useCountdown } from '@/lib/countdown';
import { DEFAULT_MOVE_SECONDS, MOVE_CHOICES } from '@/lib/ludo-session';
import { BOT_LEVELS, clearWhot, defaultConfig, isBot, loadWhot, saveWhot } from '@/lib/whot-session';
import type { WhotSeatConfig, WhotSession } from '@/lib/whot-session';
import { NAME_MAX, loadName, recordGame, saveName } from '@/lib/profile';
import { trackStart } from '@/lib/analytics';
import { pushSoon } from '@/lib/cloud';
import { playCue, whotCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import { PauseMenu } from './PauseMenu';
import { useSettings } from '@/lib/use-settings';
import { RoundSummary, RuleSwitches, Standings, WhotTable, ruleLines, whotStatus } from './WhotTable';
import { WhotTutorial } from './WhotTutorial';

const BOT_MS = 1200; // matches the online bots (1.5 × 800 ms): long enough to see the card played before the next move
/** Knockout, when nobody at the phone is still in: how long the round summary shows before the next round is dealt. */
const ROUND_MS = 2500;
const PLAYER_COUNTS = [2, 3, 4, 5, 6, 7, 8] as const;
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
      <RuleSwitches rules={rules} players={count} onChange={setRules} t={t} />
      <div className="btns" style={{ flexWrap: 'wrap' }} role="group" aria-label={t('ludo.playersN', { n: count })}>
        {PLAYER_COUNTS.map((n) => <button key={n} className="chip" aria-pressed={count === n} onClick={() => { setCount(n); if (n < ELIMINATION_MIN_PLAYERS && rules.mode) { const { mode: _m, ...rest } = rules; setRules(rest); } }}>{t('ludo.playersN', { n })}</button>)}
      </div>
      <div className="card">
        {cfg.slice(0, count).map((c, i) => (
          <div className="row" key={i}>
            <input className="name-input" value={c.name} maxLength={NAME_MAX} placeholder={i === 0 ? t('profile.yourName') : undefined} aria-label={t('ludo.nameOf', { n: i + 1 })}
              onChange={(e) => setCfg(cfg.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <div className="btns" style={{ flex: 'none' }}>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={!isBot(cfg, i)} onClick={() => setCfg(cfg.map((x, j) => (j === i ? { ...x, bot: false } : x)))}>{t('ludo.human')}</button>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={isBot(cfg, i)} onClick={() => setCfg(cfg.map((x, j) => (j === i ? { ...x, bot: true } : x)))}>{t('ludo.bot')}</button>
            </div>
          </div>
        ))}
        {cfg.slice(0, count).filter((_, i) => !isBot(cfg, i)).length > 1 && <p className="sub">{t('whot.passNote')}</p>}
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
        <button className={onContinue ? 'btn ghost' : 'btn orange'} disabled={cfg.slice(0, count).every((_, i) => isBot(cfg, i))} onClick={onStart}>{t('ludo.start')}</button>
        <button className="btn ghost" style={{ minHeight: 46 }} onClick={onLearn}>{t('ludo.learn')}</button>
        <Link href="/online#whot" className="btn ghost" style={{ minHeight: 46 }}>{t('ludo.online')}</Link>
        <Link href="/host?game=whot" className="btn ghost" style={{ minHeight: 46 }}>{t('home.wifi')}</Link>
        <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
      </div>
    </main>
  );
}

export default function WhotGame() {
  const t = useT();
  useSettings();
  const [menu, setMenu] = useState(false);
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
  /** With several people on one phone: whose cards are on the table, and whether the phone is being handed over (cards hidden). */
  const [viewer, setViewer] = useState(0);
  const [curtain, setCurtain] = useState(false);
  const prevG = useRef(g);

  useEffect(() => {
    const s = loadWhot();
    const mine = loadName().trim();
    setCfg(defaultConfig(mine));
    setSaved(s);
    setScreen('setup');
  }, []);

  const bot = (seat: number) => isBot(cfg, seat);
  const humans = cfg.slice(0, g.players).map((_, i) => i).filter((i) => !bot(i));
  /** Two or more people share the phone: each one's cards stay hidden until the phone has been handed over. */
  const shared = humans.length > 1;
  const seatView = shared ? viewer : (humans[0] ?? 0);
  const name = (s: number) => {
    const typed = cfg[s]!.name.trim();
    if (typed && !(shared && typed === 'You')) return typed;
    return shared ? t('whot.playerN', { n: s + 1 }) : s === 0 && !bot(0) ? t('ludo.you') : defaultConfig()[s]!.name;
  };
  const mine = screen === 'play' && g.winner === null && !g.roundEnd && !bot(g.turn) && !curtain && g.turn === seatView;
  const score = useMatchScore(screen === 'play', g.winner !== null, g.winner);
  const botMove = (cur: Whot, lvl: BotLevel): Whot => { const a = botPick(cur, lvl); return a.type === 'play' ? play(cur, a.card, a.want) : draw(cur); };
  /** Knockout: a person at the phone is still in the game (otherwise the rounds are dealt without waiting for a tap). */
  const peopleIn = active(g).some((p) => !bot(p));

  // The bots take their turns one after another, with a pause so the person can follow.
  useEffect(() => {
    if (screen !== 'play' || menu || g.winner !== null || g.roundEnd || !bot(g.turn)) return;
    const timer = setTimeout(() => setG((cur) => (cur.winner === null && !cur.roundEnd && isBot(cfg, cur.turn) ? botMove(cur, level) : cur)), BOT_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, g, level, cfg, menu]);

  // Knockout, with only bots left in: the next round is dealt after a short look at the summary.
  useEffect(() => {
    if (screen !== 'play' || g.winner !== null || !g.roundEnd || peopleIn) return;
    const timer = setTimeout(() => setG((cur) => nextRound(cur)), ROUND_MS);
    return () => clearTimeout(timer);
  }, [screen, g, peopleIn]);

  // When the turn passes to another person on the same phone, hide the cards until they have taken it.
  useEffect(() => {
    if (screen !== 'play' || g.winner !== null || g.roundEnd || !shared || bot(g.turn) || g.turn === viewer) return;
    setViewer(g.turn); setCurtain(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, g.turn, g.winner, g.roundEnd, shared, viewer, cfg]);

  // A sound for each move on the table, the bots' as well as the person's.
  useEffect(() => {
    const cue = screen === 'play' ? whotCue(prevG.current, g) : null;
    prevG.current = g;
    if (cue) playCue(cue);
  }, [screen, g]);

  useEffect(() => { if (screen === 'play') saveWhot({ id, g, cfg, level, moveSeconds }); }, [screen, id, g, cfg, level, moveSeconds]);
  // Two or more people sharing a phone: nobody's record.
  useEffect(() => {
    if (screen === 'play' && g.winner !== null && humans.length === 1 && recordGame(`whot:${id}`, g.winner === humans[0], 'whot')) pushSoon();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, g.winner, id]);

  const start = () => {
    const mineName = cfg[0]!.name.trim();
    if (!isBot(cfg, 0) && mineName && mineName !== 'You') saveName(mineName);
    const seated = cfg.slice(0, count).map((_, i) => i).filter((i) => !isBot(cfg, i));
    setViewer(seated[0] ?? 0); setCurtain(seated.length > 1);
    setG(newGame(count, Math.floor(Math.random() * 2 ** 31), rules));
    if (seated.length === 1) trackStart('whot', { vs: 'bot', players: count }); // a game with one person is the only kind that counts on a profile
    setTimeUp(null);
    setId(Date.now());
    setScreen('play');
  };
  const resume = () => {
    if (!saved) return;
    const seated = saved.cfg.slice(0, saved.g.players).map((_, i) => i).filter((i) => !isBot(saved.cfg, i));
    setViewer(isBot(saved.cfg, saved.g.turn) ? (seated[0] ?? 0) : saved.g.turn); setCurtain(seated.length > 1);
    setG(saved.g); setCfg(saved.cfg); setLevel(saved.level); setMoveSeconds(saved.moveSeconds ?? DEFAULT_MOVE_SECONDS); setCount(saved.g.players); setId(saved.id);
    setScreen('play');
  };

  /** Back from the table: the screen before it, the setup screen, with the game kept to Continue (a finished game is cleared). */
  const toSetup = () => {
    if (g.winner === null) setSaved(loadWhot()); else { clearWhot(); setSaved(null); }
    setScreen('setup');
  };

  // The clock on the person's move. Out of time, the move is played for them the way a balanced bot would play it.
  const clock = useCountdown(moveSeconds, `${g.turn}:${g.pick}:${g.pile.length}:${g.market.length}:${g.hands[g.turn]?.length ?? 0}`, moveSeconds > 0 && mine && !showRules, () => {
    setTimeUp(t('ludo.timeUp', { name: name(g.turn) }));
    setTimeout(() => setTimeUp(null), 4000);
    setG((cur) => {
      if (cur.winner !== null || cur.roundEnd || isBot(cfg, cur.turn)) return cur;
      return botMove(cur, 'balanced');
    });
  });

  if (screen === 'loading') return <main className="screen light whot-theme" aria-busy="true" />;
  if (screen === 'learn') return <WhotTutorial onDone={() => setScreen('setup')} />;
  if (screen === 'setup') return <Setup rules={rules} setRules={setRules} cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} level={level} setLevel={setLevel} moveSeconds={moveSeconds} setMoveSeconds={setMoveSeconds} onStart={start} onContinue={saved ? resume : null} onLearn={() => setScreen('learn')} t={t} />;

  const names = g.hands.map((_, i) => name(i));
  const v = viewFor(g, seatView);
  const closed = g.winner !== null && g.last?.kind === 'draw' && g.last.n === 0;
  const status = whotStatus(v, names, t, mine);

  if (curtain && g.winner === null && !g.roundEnd) {
    return (
      <main className="screen dark whot-theme whot-screen" aria-label={t('whot.title')}>
        <header className="lg-top">
          <button className="btn ghost small" onClick={toSetup}>{t('common.back')}</button>
          <h1>{t('whot.title')}</h1>
          <button className="btn ghost small" onClick={() => { clearWhot(); setScreen('setup'); setSaved(null); }}>{t('ludo.new')}</button>
        </header>
        <div className="wpass" role="dialog" aria-modal="true" aria-label={t('whot.passTo', { name: name(seatView) })}>
          <h1>{t('whot.passTo', { name: name(seatView) })}</h1>
          <p>{t('whot.hidden')}</p>
          <button className="btn orange" autoFocus onClick={() => setCurtain(false)}>{t('whot.imReady', { name: name(seatView) })}</button>
        </div>
      </main>
    );
  }

  return (
    <main className="screen dark whot-theme whot-screen" aria-label={t('whot.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={toSetup}>{t('common.back')}</button>
        <h1>{t('whot.title')}</h1>
        <button className="btn ghost small" onClick={() => setMenu(true)}>{t('pause.button')}</button>
      </header>
      {menu && <PauseMenu onResume={() => setMenu(false)} onNew={() => { setMenu(false); clearWhot(); setScreen('setup'); setSaved(null); }} newLabel={t('ludo.new')} />}

      <div className="lg-tools"><button className="chip" onClick={() => setShowRules(true)}>{t('ludo.rules')}</button></div>

      {moveSeconds > 0 && mine && (
        <div className={`lg-clock${clock <= 5 ? ' low' : ''}`}>
          <p role="timer" aria-label={t('ludo.clock', { name: name(g.turn), time: clockText(clock) })}>{t('ludo.clock', { name: name(g.turn), time: clockText(clock) })}</p>
          <div className="clockbar" aria-hidden="true"><span style={{ width: `${(clock / moveSeconds) * 100}%` }} /></div>
        </div>
      )}

      <WhotTable v={v} names={names} mine={mine} t={t} note={timeUp}
        onPlay={(card: number, want?: Shape) => setG((cur) => play(cur, card, want))} onDraw={() => setG((cur) => draw(cur))} />

      {showRules && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={t('whot.rulesTitle')}>
          <div className="inner" style={{ textAlign: 'left' }}>
            <h1>{t('whot.title')}</h1>
            <ul className="lg-rules">{ruleLines(g.rules).map((k) => <li key={k}>{t(k)}</li>)}</ul>
            <button className="btn orange" autoFocus onClick={() => setShowRules(false)}>{t('ludo.close')}</button>
          </div>
        </div>
      )}

      {g.winner === null && g.roundEnd && (
        <RoundSummary v={v} names={names} t={t}>
          {peopleIn
            ? <button className="btn orange" autoFocus onClick={() => setG((cur) => nextRound(cur))}>{t('whot.roundNext')}</button>
            : <p className="sub" role="status">{t('whot.roundSoon')}</p>}
        </RoundSummary>
      )}

      {g.winner !== null && (
        <div className="overlay whot-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <ScoreLine score={score} players={g.hands.map((_, i) => ({ id: i, name: name(i) }))} />
            {closed && <p>{t('whot.closed')}</p>}
            <Standings v={v} names={names} t={t} />
            <button className="btn orange" onClick={start}>{t('ludo.again')}</button>
            <button className="btn ghost" onClick={() => { clearWhot(); setScreen('setup'); setSaved(null); }}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}

