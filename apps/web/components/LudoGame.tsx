'use client';

import { ScoreLine, useMatchScore } from './MatchScore';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { BotLevel } from '@lagos/engine';
import { HOME, LAST_TRACK, MODES, RULES, barred, SEATS, handOf, handsFor, botPick, move, moveSum, movable, newGame, autoMove, options, pass, resignPlayer, roll, stuck, sumMovable } from '@/lib/ludo';
import type { Ludo, Mode } from '@/lib/ludo';
import { BOT_LEVELS, DEFAULT_MOVE_SECONDS, MOVE_CHOICES, clearLudo, defaultConfig, levelOf, loadLudo, saveLudo } from '@/lib/ludo-session';
import { clockText, useCountdown } from '@/lib/countdown';
import type { LudoSeatConfig, LudoSession } from '@/lib/ludo-session';
import { useT } from '@/lib/use-t';
import { PauseMenu } from './PauseMenu';
import { useSettings } from '@/lib/use-settings';
import { NAME_MAX, loadName, recordGame, saveName } from '@/lib/profile';
import { trackStart } from '@/lib/analytics';
import { pushSoon } from '@/lib/cloud';
import { useLudoWalk } from '@/lib/ludo-walk';
import { playCue } from '@/lib/sound';
import { Die } from './Dice';
import { LudoBoard } from './LudoBoard';
import { LudoTutorial } from './LudoTutorial';
import type { Pick } from './LudoBoard';

const LEVELS = BOT_LEVELS;
const BOT_MS = 750;
const STUCK_MS = 1100;
/** A pause before the only possible move is played, so the player sees the dice first. */
const AUTO_MS = 600;
type T = ReturnType<typeof useT>;
const RULE_LINES: Record<Mode, readonly Parameters<T>[0][]> = {
  naija: ['ludo.r.dice2', 'ludo.r.both', 'ludo.r.winAll', 'ludo.r.pieces8', 'ludo.r.exit', 'ludo.r.captureHome', 'ludo.r.againNaija'],
  flex: ['ludo.r.dice1', 'ludo.r.winAll', 'ludo.r.pieces4', 'ludo.r.exit', 'ludo.r.capture', 'ludo.r.againFlex'],
  fasttrack: ['ludo.r.dice1', 'ludo.r.winOne', 'ludo.r.pieces4', 'ludo.r.startTwo', 'ludo.r.exit', 'ludo.r.capture', 'ludo.r.againFast', 'ludo.r.barrier'],
};

export function Player({ hand, g, name, bot, onTap, t }: { hand: number[]; g: Ludo; name: string; bot: BotLevel | null; onTap: () => void; t: T }) {
  const homeAll = hand.reduce((n, s) => n + g.pieces[s]!.filter((p) => p === HOME).length, 0);
  // Fasttrack is won with one piece, so that is the count that matters.
  const home = RULES[g.mode].oneHome ? Math.min(homeAll, 1) : homeAll;
  const total = RULES[g.mode].oneHome ? 1 : hand.length * 4;
  const active = g.turn === hand[0] && g.winner === null;
  // A player with two colours gets an avatar split between them.
  const fill = hand.length > 1 ? `linear-gradient(135deg, ${SEATS[hand[0]!]!.color} 50%, ${SEATS[hand[1]!]!.color} 50%)` : SEATS[hand[0]!]!.color;
  return (
    <button type="button" className={`lg-player${active ? ' active' : ''}`} style={{ ['--seat' as string]: SEATS[hand[0]!]!.color }} aria-current={active ? 'true' : undefined}
      aria-label={t('ludo.changePlayer', { name })} onClick={onTap}>
      <span className="lg-avatar" style={{ background: fill }} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{t('ludo.homeCount', { n: home, total })}{bot && <> · {t(`setup.${bot}` as const)}</>}</small></span>
    </button>
  );
}

const LevelPicker = ({ level, onPick, t }: { level: BotLevel | null; onPick: (l: BotLevel) => void; t: T }) => (
  <div className="lg-levels" role="group" aria-label={t('ludo.botLevel')}>
    {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => onPick(l)}>{t(`setup.${l}` as const)}</button>)}
  </div>
);

/** Hand one player over to a bot, or back to a person, in the middle of a game. A bot keeps the level the game was set up with. */
function PlayerSheet({ name, bot, onSet, onClose, t }: { name: string; bot: boolean; onSet: (bot: boolean) => void; onClose: () => void; t: T }) {
  return (
    <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={t('ludo.changePlayer', { name })} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="inner">
        <h1>{name}</h1>
        <div className="lg-sheet">
          <button className="btn choice" aria-pressed={!bot} autoFocus onClick={() => onSet(false)}>{t('ludo.human')}</button>
          <button className="btn choice" aria-pressed={bot} onClick={() => onSet(true)}>{t('ludo.bot')}</button>
        </div>
        <button className="btn ghost" onClick={onClose}>{t('common.back')}</button>
      </div>
    </div>
  );
}

/** Which of several pieces on one cell to move: big buttons, because the pieces themselves are too small to tell apart. */
export function PieceChooser({ options, g, nameOf, onPick, onClose, t }: { options: Pick[]; g: Ludo; nameOf: (seat: number) => string; onPick: (p: Pick) => void; onClose: () => void; t: T }) {
  return (
    <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={t('ludo.chooseTitle')} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }}>
      <div className="inner">
        <h1>{t('ludo.chooseTitle')}</h1>
        <div className="lg-sheet">
          {options.map((o, i) => (
            <button key={`${o.seat}-${o.piece}`} className="btn choice lg-opt" autoFocus={i === 0} onClick={() => onPick(o)}>
              <span className="dot" style={{ background: SEATS[o.seat]!.color }} aria-hidden="true" />
              <span>{nameOf(o.seat)}<small>{t('ludo.toGo', { n: HOME - g.pieces[o.seat]![o.piece]! })}</small></span>
            </button>
          ))}
        </div>
        <button className="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
      </div>
    </div>
  );
}

/** Two or four players, so the four colours always share out evenly (two each, or one each). Three is not offered. */
const PLAYER_COUNTS = [2, 4] as const;

function Setup({ cfg, setCfg, count, setCount, mode, setMode, level, setLevel, moveSeconds, setMoveSeconds, onStart, onLearn, t }: {
  cfg: LudoSeatConfig[]; setCfg: (c: LudoSeatConfig[]) => void; count: number; setCount: (n: number) => void;
  mode: Mode; setMode: (m: Mode) => void; level: BotLevel; setLevel: (l: BotLevel) => void;
  moveSeconds: number; setMoveSeconds: (s: number) => void; onStart: () => void; onLearn: () => void; t: T;
}) {
  const hands = handsFor(mode, count);
  const seats = hands.map((h) => h[0]!);
  const anyHuman = seats.some((s) => !cfg[s]!.bot);
  const set = (s: number, patch: Partial<LudoSeatConfig>) => setCfg(cfg.map((c, i) => (i === s ? { ...c, ...patch } : c)));
  return (
    <main className="screen light ludo-theme" style={{ paddingTop: 28 }} aria-label={t('ludo.setupTitle')}>
      <h1>{t('ludo.setupTitle')}</h1>
      <div className="btns" role="group" aria-label={t('ludo.mode')}>
        {MODES.map((m) => <button key={m} className="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{t(`ludo.mode.${m}` as const)}</button>)}
      </div>
      <div className="card" aria-label={t('ludo.rulesTitle')}>
        <b style={{ fontSize: 14 }}>{t('ludo.rulesTitle')}</b>
        <ul className="lg-rules">{RULE_LINES[mode].map((k) => <li key={k}>{t(k)}</li>)}</ul>
      </div>
      <div className="btns" role="group" aria-label={t('ludo.playersN', { n: count })}>
        {PLAYER_COUNTS.map((n) => <button key={n} className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>{t('ludo.playersN', { n })}</button>)}
      </div>
      <div className="card">
        {seats.map((s, i) => (
          <div className="row" key={s}>
            {hands[i]!.map((c) => <span className="dot" key={c} style={{ background: SEATS[c]!.color }} aria-hidden="true" />)}
            <input className="name-input" value={cfg[s]!.name} maxLength={NAME_MAX} placeholder={i === 0 ? t('profile.yourName') : undefined} aria-label={t('ludo.nameOf', { n: i + 1 })} onChange={(e) => set(s, { name: e.target.value })} />
            <div className="btns" style={{ flex: 'none' }}>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={!cfg[s]!.bot} onClick={() => set(s, { bot: false })}>{t('ludo.human')}</button>
              <button className="chip" style={{ padding: '8px 12px' }} aria-pressed={cfg[s]!.bot} onClick={() => set(s, { bot: true })}>{t('ludo.bot')}</button>
            </div>
          </div>
        ))}
      </div>
      {count === 2 && RULES[mode].pairColours && <p>{t('ludo.twoColours')}</p>}
      <div className="light-levels"><b style={{ fontSize: 14 }}>{t('ludo.botLevel')}</b><LevelPicker level={level} onPick={setLevel} t={t} /></div>
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('opt.turnTime')}</b>
        <div className="lg-levels" role="group" aria-label={t('opt.turnTime')}>
          {MOVE_CHOICES.map((s) => <button key={s} className="chip" aria-pressed={moveSeconds === s} onClick={() => setMoveSeconds(s)}>{s ? `${s}s` : t('opt.off')}</button>)}
        </div>
      </div>
      {!anyHuman && <div className="toast" role="alert">{t('ludo.noHuman')}</div>}
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <button className="btn orange" disabled={!anyHuman} onClick={onStart}>{t('ludo.start')}</button>
        <button className="btn ghost" style={{ minHeight: 46 }} onClick={onLearn}>{t('ludo.learn')}</button>
        <Link href="/online#ludo" className="btn ghost" style={{ minHeight: 46 }}>{t('ludo.online')}</Link>
        <Link href="/host?game=ludo" className="btn ghost" style={{ minHeight: 46 }}>{t('home.wifi')}</Link>
        <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
      </div>
    </main>
  );
}

export default function LudoGame() {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const [screen, setScreen] = useState<'loading' | 'resume' | 'setup' | 'play' | 'learn'>('loading');
  const [saved, setSaved] = useState<LudoSession | null>(null);
  const [count, setCount] = useState(4);
  const [menu, setMenu] = useState(false);
  const [mode, setMode] = useState<Mode>('naija');
  const [cfg, setCfg] = useState<LudoSeatConfig[]>(() => defaultConfig());
  const [level, setLevel] = useState<BotLevel>('balanced');
  /** Seconds a person has for each move before one is played for them; 0 for no limit. */
  const [moveSeconds, setMoveSeconds] = useState(DEFAULT_MOVE_SECONDS);
  /** Shown for a few seconds after a move was played for a player whose time ran out. */
  const [timeUp, setTimeUp] = useState<string | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [g, setG] = useState<Ludo>(() => newGame(4));
  const [rollKey, setRollKey] = useState(0);
  const [shown, setShown] = useState<number[]>([1, 1]);
  /** The die the player tapped, or 'sum' for both at once; the next piece tapped moves by it. */
  const [picked, setPicked] = useState<number | 'sum' | null>(null);
  /** Several pieces on the tapped cell could move: the player says which. */
  const [choose, setChoose] = useState<Pick[] | null>(null);
  /** The player whose pill was tapped, to change them in the middle of the game. */
  const [editing, setEditing] = useState<number | null>(null);
  /** Names this game for the profile's record, so it is counted once. */
  const gameKey = useRef('');

  const { shown: onBoard, walking } = useLudoWalk(g.pieces, g.hands);

  useEffect(() => {
    const s = loadLudo();
    const mine = loadName().trim();
    // A new game starts with the name saved on this phone; the first seat is left blank until there is one.
    setCfg(defaultConfig(mine));
    // Games saved before names were remembered call the first player "You".
    if (s && mine && s.cfg[0]!.name === 'You') s.cfg[0]!.name = mine;
    setSaved(s);
    setScreen(s ? 'resume' : 'setup');
  }, []);

  const human = (seat: number) => !cfg[seat]!.bot;
  // By hand, so that in 2 v 1 the player with two colours has one score.
  const score = useMatchScore(screen === 'play', g.winner !== null, g.winner === null ? null : g.hands.find((h) => h.includes(g.winner!))?.[0] ?? g.winner);
  const mine = screen === 'play' && !walking && g.winner === null && human(g.turn);
  const choices = useMemo(() => options(g), [g]);
  // Fall back to the first die that can be used, so one tap on a piece is enough most of the time.
  const both = useMemo(() => sumMovable(g), [g]);
  const useBoth = picked === 'sum' && both.length > 0;
  const die = useBoth ? null : choices.some((c) => c.die === picked) ? (picked as number) : (choices[0]?.die ?? null);
  const name = (s: number) => cfg[s]!.name.trim() || (s === 0 && !cfg[s]!.bot ? t('ludo.you') : SEATS[s]!.name);
  /** The first seat is this phone's owner: remember what they call themselves for next time, in either game. */
  const keepName = () => { const mine = cfg[0]!.name.trim(); if (!cfg[0]!.bot && mine && mine !== 'You') saveName(mine); };
  const botOf = (seat: number): BotLevel | null => (cfg[seat]!.bot ? levelOf(cfg, seat, level) : null);
  // A bot's level is chosen when the game is set up and stays for the whole game; only who plays a seat can change.
  const setPlayer = (seat: number, bot: boolean) => setCfg(cfg.map((c, i) => (i === seat ? { ...c, bot } : c)));
  const nameOnBoard = (s: number) => (g.hands.some((h) => h.length > 1) ? `${name(handOf(g, s)[0]!)} ${SEATS[s]!.name}` : name(s));
  const move1 = (p: Pick) => {
    if (die === null && !useBoth) return;
    setTimeUp(null);
    if (useBoth) setPicked(null);
    setG((cur) => {
      if (!human(cur.turn)) return cur;
      return useBoth ? moveSum(cur, { seat: p.seat, piece: p.piece }) : move(cur, { seat: p.seat, piece: p.piece, die: die! });
    });
  };

  // On one phone the person whose turn it is resigns; when a bot is moving, the first person still playing. If nobody is left to play, the game ends.
  const humanHand = g.hands.findIndex((h) => human(h[0]!));
  const turnHand = g.hands.findIndex((h) => h.includes(g.turn));
  const resignSeat = g.hands[human(g.hands[turnHand]?.[0] ?? -1) ? turnHand : humanHand]?.[0] ?? g.turn;
  const resignNow = () => {
    setResigning(false);
    const hand = g.hands.findIndex((h) => h[0] === resignSeat);
    if (hand < 0) return;
    const next = resignPlayer(g, hand);
    if (next.winner === null && !next.hands.some((h) => human(h[0]!))) { clearLudo(); setScreen('setup'); return; }
    setG(next); setPicked(null); setTimeUp(null);
  };

  const start = (n = count) => {
    keepName(); gameKey.current = `ludo:${Date.now()}`;
    const people = cfg.slice(0, n).filter((c) => !c.bot).length;
    if (people >= 1) trackStart('ludo', { vs: people > 1 ? 'local' : 'bot', mode, players: n });
    const game = newGame(n, 1, mode);
    setCount(n); setG(game); setShown([1, 1]); setPicked(null); setScreen('play');
    saveLudo({ g: game, cfg, level, moveSeconds });
  };
  const resume = (s: LudoSession) => { setCfg(s.cfg); setLevel(s.level); setMoveSeconds(s.moveSeconds ?? DEFAULT_MOVE_SECONDS); setCount(s.g.hands.length); setMode(s.g.mode); setG(s.g); setShown(s.g.dice ?? [1, 1]); gameKey.current = `ludo:${s.savedAt}`; setScreen('play'); };

  // A finished game goes on the profile once: it is the first person's (the first human seat's) win or loss.
  useEffect(() => {
    if (screen !== 'play' || g.winner === null || !gameKey.current) return;
    const me = g.hands.find((h) => !cfg[h[0]!]!.bot)?.[0];
    if (me === undefined) return;
    if (recordGame(gameKey.current, handOf(g, g.winner)[0] === me, 'ludo')) pushSoon();
  }, [screen, g.winner]);

  useEffect(() => { if (screen === 'play') saveLudo({ g, cfg, level, moveSeconds }); }, [g, cfg, level, moveSeconds, screen]);

  const doRoll = (auto = false) => {
    if (!auto) setTimeUp(null);
    const d = () => 1 + Math.floor(Math.random() * 6);
    const [a, b] = [d(), d()];
    playCue('roll');
    setShown(RULES[g.mode].dice === 2 ? [a, b] : [a]); setRollKey((k) => k + 1); setPicked(null);
    setG((cur) => roll(cur, a, b));
  };

  // Bots roll and pick; a roll nobody can use is shown briefly and passed.
  useEffect(() => {
    if (screen !== 'play' || walking || menu || g.winner !== null) return;
    if (stuck(g)) { const id = setTimeout(() => setG((cur) => pass(cur)), STUCK_MS); return () => clearTimeout(id); }
    if (human(g.turn)) {
      // When only one piece can move, and it ends up in the same place however it is played, nobody has to tap.
      if (!autoMove(g)) return;
      const only = setTimeout(() => setG((cur) => { const step = human(cur.turn) ? autoMove(cur) : null; return step ? move(cur, step) : cur; }), AUTO_MS);
      return () => clearTimeout(only);
    }
    const id = setTimeout(() => {
      if (g.dice === null) doRoll();
      else setG((cur) => { const step = botPick(cur, levelOf(cfg, cur.turn, level)); return move(cur, step); });
    }, BOT_MS);
    return () => clearTimeout(id);
  }, [g, cfg, level, screen, walking, menu]);

  // The clock on a person's move. Out of time, the roll or the move is played for them (the way a balanced bot would).
  const timed = moveSeconds > 0 && mine && !(g.dice !== null && choices.length === 0);
  const clock = useCountdown(moveSeconds, `${g.turn}:${g.dice?.join('') ?? '-'}:${g.left.join('')}`, timed, () => {
    setChoose(null); setPicked(null);
    setTimeUp(t('ludo.timeUp', { name: name(g.turn) }));
    setTimeout(() => setTimeUp(null), 4000);
    if (g.dice === null) doRoll(true);
    else setG((cur) => (human(cur.turn) && cur.dice !== null && options(cur).length > 0 ? move(cur, botPick(cur, 'balanced')) : cur));
  });

  // A chooser belongs to one roll: drop it when the turn or the dice move on.
  useEffect(() => { if (choose && !(mine && g.dice !== null)) setChoose(null); }, [choose, mine, g.dice]);

  if (screen === 'loading') return <main className="screen dark ludo-theme ludo-screen" aria-busy="true" />;

  if (screen === 'resume' && saved) {
    return (
      <main className="screen dark ludo-theme" style={{ paddingTop: 44 }} aria-label={t('ludo.title')}>
        <h1>{t('ludo.title')}</h1>
        <p>{t('ludo.savedNote')}</p>
        <div className="spacer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button className="btn orange" onClick={() => resume(saved)}>{t('ludo.continue')}</button>
          <button className="btn ghost" onClick={() => { clearLudo(); setSaved(null); setScreen('setup'); }}>{t('ludo.new')}</button>
          <Link href="/" className="btn ghost">{t('common.back')}</Link>
        </div>
      </main>
    );
  }

  if (screen === 'setup') {
    return <Setup cfg={cfg} setCfg={setCfg} count={count} setCount={setCount} mode={mode} setMode={setMode} level={level} setLevel={setLevel} moveSeconds={moveSeconds} setMoveSeconds={setMoveSeconds} onStart={() => start()} onLearn={() => setScreen('learn')} t={t} />;
  }
  if (screen === 'learn') return <LudoTutorial onDone={() => setScreen('setup')} />;

  const shownName = name(g.turn);
  const sixText = t(RULES[g.mode].dice === 2 ? 'ludo.six' : 'ludo.sixOne');
  // Fasttrack: this player's piece stands at the barrier and has no capture yet to get through.
  const atBarrier = RULES[g.mode].barrier && !g.lifted && g.caps[handOf(g, g.turn)[0]!] === 0 && handOf(g, g.turn).some((s) => g.pieces[s]!.includes(LAST_TRACK));
  let status: string;
  if (g.winner !== null) status = t('ludo.wins', { name: name(g.winner) });
  else if (stuck(g) && atBarrier) status = t('ludo.barrier');
  else if (stuck(g)) status = t(g.bonus ? 'ludo.noMoveAgain' : 'ludo.noMove');
  else if (g.event.kind === 'capture' && g.event.other !== undefined && g.dice === null) status = t(RULES[g.mode].captureGoesHome ? 'ludo.captureHome' : 'ludo.capture', { name: name(g.event.seat), other: name(g.event.other) });
  else if (mine && g.dice !== null) status = t('ludo.pick');
  else if (mine) status = g.event.kind === 'six' ? sixText : (g.hands.filter((h) => human(h[0]!)).length > 1 ? t('ludo.turnRoll', { name: shownName }) : t('ludo.yourTurn'));
  else status = g.event.kind === 'six' && g.dice === null ? sixText : t('ludo.thinking', { name: shownName });

  return (
    <main className="screen dark ludo-theme ludo-screen" aria-label={t('ludo.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={() => { if (g.winner === null) { const s = loadLudo(); setSaved(s); setScreen(s ? 'resume' : 'setup'); } else { clearLudo(); setSaved(null); setScreen('setup'); } }}>{t('common.back')}</button>
        <h1>{t('ludo.title')}</h1>
        <button className="btn ghost small" onClick={() => setMenu(true)}>{t('pause.button')}</button>
      </header>
      {menu && <PauseMenu onResume={() => setMenu(false)} onNew={() => { setMenu(false); clearLudo(); setScreen('setup'); }} newLabel={t('ludo.new')} />}

      <div className="lg-tools">
        <span className="lg-label" aria-label={t('ludo.mode')}>{t(`ludo.mode.${g.mode}` as const)}</span>
        <button className="chip" onClick={() => setShowRules(true)}>{t('ludo.rules')}</button>
        {g.winner === null && <button className="chip" onClick={() => setResigning(true)}>{t('ludo.resign')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>

      <div className="lg-row lg-rowa">{g.hands.filter((h) => h[0] === 1 || h[0] === 2).map((h) => <Player key={h[0]} hand={h} g={g} name={name(h[0]!)} bot={botOf(h[0]!)} onTap={() => setEditing(h[0]!)} t={t} />)}</div>

      <div className={`lg-board-wrap${walking ? ' walking' : ''}`}>
        <LudoBoard
          quick={walking} pieces={onBoard}
          seats={g.seats} locked={g.seats.filter((x) => barred(g, x))}
          label={t('ludo.boardAria')}
          movable={!mine ? [] : useBoth ? both : die !== null ? movable(g, die) : []}
          onPick={move1}
          onChoose={setChoose}
          nameOf={nameOnBoard}
        />
      </div>

      <div className="lg-row lg-rowb">{g.hands.filter((h) => h[0] === 0 || h[0] === 3).map((h) => <Player key={h[0]} hand={h} g={g} name={name(h[0]!)} bot={botOf(h[0]!)} onTap={() => setEditing(h[0]!)} t={t} />)}</div>

      <div className="lg-dock">
        <div className="lg-dice" key={rollKey}>
          {(g.dice ?? shown.slice(0, RULES[g.mode].dice)).map((n, i) => {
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
        {mine && both.length > 0 && (
          <button type="button" className={`lg-sum${useBoth ? ' on' : ''}`} aria-pressed={useBoth} aria-label={t('ludo.sumAria', { n: g.left[0]! + g.left[1]! })} onClick={() => setPicked(useBoth ? null : 'sum')}>
            <small>{t('ludo.sum')}</small><b>{g.left[0]! + g.left[1]!}</b>
          </button>
        )}
        <button className="btn orange lg-roll" disabled={!mine || g.dice !== null} onClick={() => doRoll()}>{t('ludo.roll')}</button>
      </div>
      {timed && (
        <div className={`lg-clock${clock <= 5 ? ' low' : ''}`}>
          <p role="timer" aria-label={t('ludo.clock', { name: shownName, time: clockText(clock) })}>{t('ludo.clock', { name: shownName, time: clockText(clock) })}</p>
          <div className="clockbar" aria-hidden="true"><span style={{ width: `${(clock / moveSeconds) * 100}%` }} /></div>
        </div>
      )}
      <p className="lg-status" role="status" aria-live="polite">{timeUp ?? status}</p>

      {choose && <PieceChooser options={choose} g={g} nameOf={nameOnBoard} onPick={(p) => { setChoose(null); move1(p); }} onClose={() => setChoose(null)} t={t} />}
      {editing !== null && <PlayerSheet name={name(editing)} bot={cfg[editing]!.bot} onSet={(b) => { setPlayer(editing, b); setEditing(null); }} onClose={() => setEditing(null)} t={t} />}

      {resigning && (
        <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={t('ludo.resign')} onKeyDown={(e) => { if (e.key === 'Escape') setResigning(false); }}>
          <div className="inner">
            <h1>{name(resignSeat)}</h1>
            <p role="alert">{t('ludo.resignConfirm')}</p>
            <button className="btn orange" onClick={resignNow}>{t('ludo.resignYes')}</button>
            <button className="btn ghost" autoFocus onClick={() => setResigning(false)}>{t('pause.stay')}</button>
          </div>
        </div>
      )}

      {showRules && (
        <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={t('ludo.rulesTitle')}>
          <div className="inner" style={{ textAlign: 'left' }}>
            <h1>{t(`ludo.mode.${g.mode}` as const)}</h1>
            <p>{t('ludo.howTo')}</p>
            <ul className="lg-rules">{RULE_LINES[g.mode].map((k) => <li key={k}>{t(k)}</li>)}</ul>
            <button className="btn orange" autoFocus onClick={() => setShowRules(false)}>{t('ludo.close')}</button>
          </div>
        </div>
      )}

      {g.winner !== null && !walking && (
        <div className="overlay ludo-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <ScoreLine score={score} players={g.hands.map((h) => ({ id: h[0]!, name: name(h[0]!) }))} />
            <button className="btn orange" onClick={() => start(g.hands.length)}>{t('ludo.again')}</button>
            {/* Back goes to Ludo's own start screen (to change mode or players); the games list is one more Back from there. */}
            <button className="btn ghost" onClick={() => { clearLudo(); setScreen('setup'); }}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}
