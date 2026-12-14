'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { HOME, HANDS, SEATS, handOf, botPick, move, movable, newGame, options, pass, roll, stuck } from '@/lib/ludo';
import type { Ludo } from '@/lib/ludo';
import { clearLudo, defaultConfig, loadLudo, saveLudo } from '@/lib/ludo-session';
import type { LudoSeatConfig, LudoSession } from '@/lib/ludo-session';
import { useT } from '@/lib/use-t';
import { useSettings } from '@/lib/use-settings';
import { useLudoWalk } from '@/lib/ludo-walk';
import { playCue } from '@/lib/sound';
import { Die } from './Dice';
import { LudoBoard } from './LudoBoard';

const LEVELS: BotLevel[] = ['cautious', 'balanced', 'aggressive'];
const BOT_MS = 750;
const STUCK_MS = 1100;
type T = ReturnType<typeof useT>;

function Player({ hand, g, name, t }: { hand: number[]; g: Ludo; name: string; t: T }) {
  const home = hand.reduce((n, s) => n + g.pieces[s]!.filter((p) => p === HOME).length, 0);
  const active = g.turn === hand[0] && g.winner === null;
  // A player with two colours gets an avatar split between them.
  const fill = hand.length > 1 ? `linear-gradient(135deg, ${SEATS[hand[0]!]!.color} 50%, ${SEATS[hand[1]!]!.color} 50%)` : SEATS[hand[0]!]!.color;
  return (
    <div className={`lg-player${active ? ' active' : ''}`} style={{ ['--seat' as string]: SEATS[hand[0]!]!.color }} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" style={{ background: fill }} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{t('ludo.homeCount', { n: home, total: hand.length * 4 })}</small></span>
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
  const hands = HANDS[count === 2 ? 2 : 4];
  const seats = hands.map((h) => h[0]!);
  const anyHuman = seats.some((s) => !cfg[s]!.bot);
  const set = (s: number, patch: Partial<LudoSeatConfig>) => setCfg(cfg.map((c, i) => (i === s ? { ...c, ...patch } : c)));
  return (
    <main className="screen light ludo-theme" style={{ paddingTop: 28 }} aria-label={t('ludo.setupTitle')}>
      <h1>{t('ludo.setupTitle')}</h1>
      <div className="btns" role="group" aria-label={t('ludo.playersN', { n: count })}>
        {[2, 4].map((n) => <button key={n} className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>{t('ludo.playersN', { n })}</button>)}
      </div>
      <div className="card">
        {seats.map((s, i) => (
          <div className="row" key={s}>
            {hands[i]!.map((c) => <span className="dot" key={c} style={{ background: SEATS[c]!.color }} aria-hidden="true" />)}
            <input className="name-input" value={cfg[s]!.name} maxLength={14} aria-label={t('ludo.nameOf', { n: i + 1 })} onChange={(e) => set(s, { name: e.target.value })} />
            <div className="btns" style={{ flex: 'none' }}>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={!cfg[s]!.bot} onClick={() => set(s, { bot: false })}>{t('ludo.human')}</button>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={cfg[s]!.bot} onClick={() => set(s, { bot: true })}>{t('ludo.bot')}</button>
            </div>
          </div>
        ))}
      </div>
      {count === 2 && <p>{t('ludo.twoColours')}</p>}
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
  const [prefs, setPrefs] = useSettings();
  const [screen, setScreen] = useState<'loading' | 'resume' | 'setup' | 'play'>('loading');
  const [saved, setSaved] = useState<LudoSession | null>(null);
  const [count, setCount] = useState(4);
  const [cfg, setCfg] = useState<LudoSeatConfig[]>(() => defaultConfig());
  const [level, setLevel] = useState<BotLevel>('balanced');
  const [g, setG] = useState<Ludo>(() => newGame(4));
  const [rollKey, setRollKey] = useState(0);
  const [shown, setShown] = useState<[number, number]>([1, 1]);
  /** The die the player tapped; the next piece tapped moves by it. */
  const [picked, setPicked] = useState<number | null>(null);

  const { shown: onBoard, walking } = useLudoWalk(g.pieces, g.hands);

  useEffect(() => {
    const s = loadLudo();
    setSaved(s);
    setScreen(s ? 'resume' : 'setup');
  }, []);

  const human = (seat: number) => !cfg[seat]!.bot;
  const mine = screen === 'play' && !walking && g.winner === null && human(g.turn);
  const choices = useMemo(() => options(g), [g]);
  // Fall back to the first die that can be used, so one tap on a piece is enough most of the time.
  const die = choices.some((c) => c.die === picked) ? picked! : (choices[0]?.die ?? null);
  const name = (s: number) => cfg[s]!.name.trim() || SEATS[s]!.name;

  const start = (n = count) => {
    const game = newGame(n);
    setCount(n); setG(game); setShown([1, 1]); setPicked(null); setScreen('play');
    saveLudo({ g: game, cfg, level });
  };
  const resume = (s: LudoSession) => { setCfg(s.cfg); setLevel(s.level); setCount(s.g.hands.length); setG(s.g); setShown(s.g.dice ?? [1, 1]); setScreen('play'); };

  useEffect(() => { if (screen === 'play') saveLudo({ g, cfg, level }); }, [g, screen]);

  const doRoll = () => {
    const d = () => 1 + Math.floor(Math.random() * 6);
    const [a, b] = [d(), d()];
    playCue('roll');
    setShown([a, b]); setRollKey((k) => k + 1); setPicked(null);
    setG((cur) => roll(cur, a, b));
  };

  // Bots roll and pick; a roll nobody can use is shown briefly and passed.
  useEffect(() => {
    if (screen !== 'play' || walking || g.winner !== null) return;
    if (stuck(g)) { const id = setTimeout(() => setG((cur) => pass(cur)), STUCK_MS); return () => clearTimeout(id); }
    if (human(g.turn)) return;
    const id = setTimeout(() => {
      if (g.dice === null) doRoll();
      else setG((cur) => { const step = botPick(cur, level); return move(cur, step); });
    }, BOT_MS);
    return () => clearTimeout(id);
  }, [g, level, screen, walking]);

  if (screen === 'loading') return <main className="screen dark ludo-theme ludo-screen" aria-busy="true" />;

  if (screen === 'resume' && saved) {
    return (
      <main className="screen dark ludo-theme" style={{ paddingTop: 44 }} aria-label={t('ludo.title')}>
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
  else if (stuck(g)) status = t(g.bonus ? 'ludo.noMoveAgain' : 'ludo.noMove');
  else if (g.event.kind === 'capture' && g.event.other !== undefined && g.dice === null) status = t('ludo.capture', { name: name(g.event.seat), other: name(g.event.other) });
  else if (mine && g.dice !== null) status = t('ludo.pick');
  else if (mine) status = g.event.kind === 'six' ? t('ludo.six') : (g.hands.filter((h) => human(h[0]!)).length > 1 ? t('ludo.turnRoll', { name: shownName }) : t('ludo.yourTurn'));
  else status = g.event.kind === 'six' && g.dice === null ? t('ludo.six') : t('ludo.thinking', { name: shownName });

  return (
    <main className="screen dark ludo-theme ludo-screen" aria-label={t('ludo.title')}>
      <header className="lg-top">
        <Link href="/" className="btn ghost small">{t('common.back')}</Link>
        <h1>{t('ludo.title')}</h1>
        <button className="btn ghost small" onClick={() => { clearLudo(); setScreen('setup'); }}>{t('ludo.new')}</button>
      </header>

      <div className="lg-tools">
        <LevelPicker level={level} onPick={setLevel} t={t} />
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>

      <div className="lg-row">{g.hands.filter((h) => h[0] === 1 || h[0] === 2).map((h) => <Player key={h[0]} hand={h} g={g} name={name(h[0]!)} t={t} />)}</div>

      <div className={`lg-board-wrap${walking ? ' walking' : ''}`}>
        <LudoBoard
          pieces={onBoard}
          seats={g.seats}
          label={t('ludo.boardAria')}
          movable={mine && die !== null ? movable(g, die) : []}
          onPick={({ seat, piece }) => { if (die !== null) setG((cur) => (human(cur.turn) ? move(cur, { seat, piece, die }) : cur)); }}
          nameOf={(s) => (g.hands.length === 2 ? `${name(handOf(g, s)[0]!)} ${SEATS[s]!.name}` : name(s))}
        />
      </div>

      <div className="lg-row">{g.hands.filter((h) => h[0] === 0 || h[0] === 3).map((h) => <Player key={h[0]} hand={h} g={g} name={name(h[0]!)} t={t} />)}</div>

      <div className="lg-dock">
        <div className="lg-dice" key={rollKey}>
          {(g.dice ?? shown).map((n, i) => {
            // With one die left, the matching die that was used first is the one dimmed.
            const used = g.dice !== null && (g.left.length === 0 || (g.left.length === 1 && (g.dice[0] === g.dice[1] ? i === 0 : n !== g.left[0])));
            const can = mine && !used && choices.some((c) => c.die === n);
            const on = can && n === die && (g.dice![0] !== g.dice![1] || g.left.length === 1 || i === 0);
            return (
              <button
                key={i} type="button" className={`lg-die${on ? ' on' : ''}${used ? ' used' : ''}`} disabled={!can}
                aria-pressed={can ? on : undefined} aria-label={t(used ? 'ludo.dieUsed' : 'ludo.dieAria', { n })} onClick={() => setPicked(n)}
              >
                <Die n={n} />
              </button>
            );
          })}
        </div>
        <button className="btn orange lg-roll" disabled={!mine || g.dice !== null} onClick={doRoll}>{t('ludo.roll')}</button>
      </div>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>

      {g.winner !== null && !walking && (
        <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <button className="btn orange" onClick={() => start(g.hands.length)}>{t('ludo.again')}</button>
            <button className="btn ghost" onClick={() => { clearLudo(); setScreen('setup'); }}>{t('ludo.new')}</button>
            <Link href="/" className="btn ghost">{t('common.back')}</Link>
          </div>
        </div>
      )}
    </main>
  );
}
