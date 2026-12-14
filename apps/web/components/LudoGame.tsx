'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { HOME, SEATS, SEAT_SETS, botPick, move, movable, newGame, pass, roll, stuck } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';
import { clearLudo, defaultConfig, loadLudo, saveLudo } from '@/lib/ludo-session';
import type { LudoSeatConfig, LudoSession } from '@/lib/ludo-session';
import { useT } from '@/lib/use-t';
import { Die } from './Dice';
import { LudoBoard } from './LudoBoard';

const LEVELS: BotLevel[] = ['cautious', 'balanced', 'aggressive'];
const BOT_MS = 750;
const STUCK_MS = 1100;
type T = ReturnType<typeof useT>;

function Player({ seat, g, name, t }: { seat: number; g: Ludo; name: string; t: T }) {
  const home = g.pieces[seat]!.filter((p) => p === HOME).length;
  const active = g.turn === seat && g.winner === null;
  return (
    <div className={`lg-player${active ? ' active' : ''}`} style={{ ['--seat' as string]: SEATS[seat]!.color }} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{t('ludo.homeCount', { n: home })}</small></span>
    </div>
  );
}

const LevelPicker = ({ level, onPick, t }: { level: BotLevel; onPick: (l: BotLevel) => void; t: T }) => (
  <div className="lg-levels" role="group" aria-label={t('ludo.botLevel')}>
    {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => onPick(l)}>{t(`setup.${l}` as const)}</button>)}
  </div>
);

function Setup({ cfg, setCfg, count, setCount, level, setLevel, onStart, t }: {
  cfg: LudoSeatConfig[]; setCfg: (c: LudoSeatConfig[]) => void; count: number; setCount: (n: number) => void;
  level: BotLevel; setLevel: (l: BotLevel) => void; onStart: () => void; t: T;
}) {
  const seats = SEAT_SETS[count]!;
  const anyHuman = seats.some((s) => !cfg[s]!.bot);
  const set = (s: number, patch: Partial<LudoSeatConfig>) => setCfg(cfg.map((c, i) => (i === s ? { ...c, ...patch } : c)));
  return (
    <main className="screen light" style={{ paddingTop: 28 }} aria-label={t('ludo.setupTitle')}>
      <h1>{t('ludo.setupTitle')}</h1>
      <div className="btns" role="group" aria-label={t('ludo.playersN', { n: count })}>
        {[2, 3, 4].map((n) => <button key={n} className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>{t('ludo.playersN', { n })}</button>)}
      </div>
      <div className="card">
        {seats.map((s, i) => (
          <div className="row" key={s}>
            <span className="dot" style={{ background: SEATS[s]!.color }} aria-hidden="true" />
            <input className="name-input" value={cfg[s]!.name} maxLength={14} aria-label={t('ludo.nameOf', { n: i + 1 })} onChange={(e) => set(s, { name: e.target.value })} />
            <div className="btns" style={{ flex: 'none' }}>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={!cfg[s]!.bot} onClick={() => set(s, { bot: false })}>{t('ludo.human')}</button>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={cfg[s]!.bot} onClick={() => set(s, { bot: true })}>{t('ludo.bot')}</button>
            </div>
          </div>
        ))}
      </div>
      <div className="light-levels"><b style={{ fontSize: 14 }}>{t('ludo.botLevel')}</b><LevelPicker level={level} onPick={setLevel} t={t} /></div>
      {!anyHuman && <div className="toast" role="alert">{t('ludo.noHuman')}</div>}
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <button className="btn orange" disabled={!anyHuman} onClick={onStart}>{t('ludo.start')}</button>
        <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
      </div>
    </main>
  );
}

export default function LudoGame() {
  const t = useT();
  const [screen, setScreen] = useState<'loading' | 'resume' | 'setup' | 'play'>('loading');
  const [saved, setSaved] = useState<LudoSession | null>(null);
  const [count, setCount] = useState(4);
  const [cfg, setCfg] = useState<LudoSeatConfig[]>(() => defaultConfig());
  const [level, setLevel] = useState<BotLevel>('balanced');
  const [g, setG] = useState<Ludo>(() => newGame(4));
  const [rollKey, setRollKey] = useState(0);
  const [shown, setShown] = useState(1);

  useEffect(() => {
    const s = loadLudo();
    setSaved(s);
    setScreen(s ? 'resume' : 'setup');
  }, []);

  const human = (seat: number) => !cfg[seat]!.bot;
  const mine = screen === 'play' && g.winner === null && human(g.turn);
  const options = useMemo(() => movable(g), [g]);
  const name = (s: number) => cfg[s]!.name.trim() || SEATS[s]!.name;

  const start = (n = count) => {
    const game = newGame(n);
    setCount(n); setG(game); setShown(1); setScreen('play');
    saveLudo({ g: game, cfg, level });
  };
  const resume = (s: LudoSession) => { setCfg(s.cfg); setLevel(s.level); setCount(s.g.seats.length); setG(s.g); setShown(s.g.dice ?? 1); setScreen('play'); };

  useEffect(() => { if (screen === 'play') saveLudo({ g, cfg, level }); }, [g, screen]);

  const doRoll = () => {
    const v = 1 + Math.floor(Math.random() * 6);
    setShown(v); setRollKey((k) => k + 1);
    setG((cur) => roll(cur, v));
  };

  // Bots roll and pick; a roll nobody can use is shown briefly and passed.
  useEffect(() => {
    if (screen !== 'play' || g.winner !== null) return;
    if (stuck(g)) { const id = setTimeout(() => setG((cur) => pass(cur)), STUCK_MS); return () => clearTimeout(id); }
    if (human(g.turn)) return;
    const id = setTimeout(() => {
      if (g.dice === null) doRoll(); else setG((cur) => move(cur, botPick(cur, level)));
    }, BOT_MS);
    return () => clearTimeout(id);
  }, [g, level, screen]);

  if (screen === 'loading') return <main className="screen dark ludo-screen" aria-busy="true" />;

  if (screen === 'resume' && saved) {
    return (
      <main className="screen dark" style={{ paddingTop: 44 }} aria-label={t('ludo.title')}>
        <h1>{t('ludo.title')}</h1>
        <p>{t('ludo.savedNote')}</p>
        <div className="spacer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button className="btn orange" onClick={() => resume(saved)}>{t('ludo.continue')}</button>
          <button className="btn ghost" onClick={() => { clearLudo(); setSaved(null); setScreen('setup'); }}>{t('ludo.new')}</button>
        </div>
      </main>
    );
  }

  if (screen === 'setup') {
    return <Setup cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} level={level} setLevel={setLevel} onStart={() => start()} t={t} />;
  }

  const shownName = name(g.turn);
  let status: string;
  if (g.winner !== null) status = t('ludo.wins', { name: name(g.winner) });
  else if (stuck(g)) status = t('ludo.noMove');
  else if (g.event.kind === 'capture' && g.event.other !== undefined && g.dice === null) status = t('ludo.capture', { name: name(g.event.seat), other: name(g.event.other) });
  else if (mine && g.dice !== null) status = t('ludo.pick');
  else if (mine) status = g.event.kind === 'six' ? t('ludo.six') : (cfg.filter((c, i) => g.seats.includes(i) && !c.bot).length > 1 ? t('ludo.turnRoll', { name: shownName }) : t('ludo.yourTurn'));
  else status = g.event.kind === 'six' && g.dice === null ? t('ludo.six') : t('ludo.thinking', { name: shownName });

  return (
    <main className="screen dark ludo-screen" aria-label={t('ludo.title')}>
      <header className="lg-top">
        <Link href="/" className="btn ghost small">{t('common.back')}</Link>
        <h1>{t('ludo.title')}</h1>
        <button className="btn ghost small" onClick={() => { clearLudo(); setScreen('setup'); }}>{t('ludo.new')}</button>
      </header>

      <LevelPicker level={level} onPick={setLevel} t={t} />

      <div className="lg-row">{g.seats.filter((s) => s === 1 || s === 2).map((s) => <Player key={s} seat={s} g={g} name={name(s)} t={t} />)}</div>

      <div className="lg-board-wrap">
        <LudoBoard
          pieces={g.pieces}
          seats={g.seats}
          label={t('ludo.boardAria')}
          movable={mine ? options.map((piece) => ({ seat: g.turn, piece })) : []}
          onPick={({ seat, piece }) => setG((cur) => (cur.turn === seat && human(seat) ? move(cur, piece) : cur))}
          nameOf={name}
        />
      </div>

      <div className="lg-row">{g.seats.filter((s) => s === 0 || s === 3).map((s) => <Player key={s} seat={s} g={g} name={name(s)} t={t} />)}</div>

      <div className="lg-dock">
        <div className={`lg-die${g.dice !== null ? ' set' : ''}`} key={rollKey} role="img" aria-label={t('ludo.dieAria', { n: g.dice ?? shown })}>
          <Die n={g.dice ?? shown} />
        </div>
        <button className="btn orange lg-roll" disabled={!mine || g.dice !== null} onClick={doRoll}>{t('ludo.roll')}</button>
      </div>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>

      {g.winner !== null && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <button className="btn orange" onClick={() => start(g.seats.length)}>{t('ludo.again')}</button>
            <button className="btn ghost" onClick={() => { clearLudo(); setScreen('setup'); }}>{t('ludo.new')}</button>
            <Link href="/" className="btn ghost">{t('common.back')}</Link>
          </div>
        </div>
      )}
    </main>
  );
}
