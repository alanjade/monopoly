'use client';

import { ScoreLine, useMatchScore } from './MatchScore';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { LEVELS, MODES, botStep, sizeOf, count, legalSteps, movablePieces, mustCapture, newGame, play, resign, squareName } from '@/lib/draughts';
import type { Draughts, Level, Mode, Options, Side, Step } from '@/lib/draughts';
import { UNDO_MAX, clearDraughts, defaultSetup, loadDraughts, rulesOf, saveDraughts } from '@/lib/draughts-session';
import type { DraughtsSetup } from '@/lib/draughts-session';
import { NAME_MAX, loadName, recordGame } from '@/lib/profile';
import { trackStart } from '@/lib/analytics';
import { pushSoon } from '@/lib/cloud';
import { playCue } from '@/lib/sound';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';
import { PauseMenu } from './PauseMenu';
import { DraughtsBoard, SIDE_COLOR } from './DraughtsBoard';
import { DraughtsTutorial } from './DraughtsTutorial';

type T = ReturnType<typeof useT>;
const BOT_MS = 650;
/** The next jump of a chain follows faster, so a double jump reads as one move. */
const CHAIN_MS = 450;
type Variants = Pick<Draughts, 'backward' | 'majority' | 'mirrored' | 'crown'> & { size?: number; board?: Draughts['board'] };
export const ruleLines = (flying: boolean, v: Variants = {}) => {
  const n = v.board ? sizeOf(v.board) : v.size ?? 8;
  const board = n === 12 ? 'draughts.r.board12' : n === 10 ? (v.mirrored ? 'draughts.r.board10m' : 'draughts.r.board10') : 'draughts.r.board';
  const crown = v.crown === 'pass' ? 'draughts.r.crownPass' : v.crown === 'promote' ? 'draughts.r.crownPromote' : 'draughts.r.crown';
  return [board, flying ? 'draughts.r.moveFlying' : 'draughts.r.move', flying ? 'draughts.r.captureFlying' : 'draughts.r.capture', ...(v.backward ? ['draughts.r.backward' as const] : []), ...(v.majority ? ['draughts.r.majority' as const] : []), 'draughts.r.chain', crown, 'draughts.r.win'] as const;
};
export const colourKey = (side: Side): 'draughts.green' | 'draughts.gold' => (side === 0 ? 'draughts.green' : 'draughts.gold');

function Rules({ t, flying, v }: { t: T; flying: boolean; v: Variants }) {
  return (
    <div className="card" aria-label={t('draughts.rulesTitle')}>
      <b style={{ fontSize: 14 }}>{t('draughts.rulesTitle')}</b>
      <ul className="lg-rules">{ruleLines(flying, v).map((k) => <li key={k}>{t(k)}</li>)}</ul>
    </div>
  );
}

/** The rules in a dialog, for both the local and the online screen. */
export function RulesDialog({ onClose, t, flying, variants }: { onClose: () => void; t: T; flying: boolean; variants?: Variants }) {
  return (
    <div className="overlay draughts-theme" role="dialog" aria-modal="true" aria-label={t('draughts.rulesTitle')}>
      <div className="inner">
        <h1>{t('draughts.title')}</h1>
        <ul className="lg-rules">{ruleLines(flying, variants).map((k) => <li key={k}>{t(k)}</li>)}</ul>
        <button className="btn orange" autoFocus onClick={onClose}>{t('draughts.close')}</button>
      </div>
    </div>
  );
}

/** Asks before giving a game up. */
export function ResignDialog({ onYes, onNo, t }: { onYes: () => void; onNo: () => void; t: T }) {
  return (
    <div className="overlay draughts-theme" role="dialog" aria-modal="true" aria-label={t('draughts.resignQ')}>
      <div className="inner">
        <h1>{t('draughts.resignQ')}</h1>
        <button className="btn orange" autoFocus onClick={onYes}>{t('draughts.yesResign')}</button>
        <button className="btn ghost" onClick={onNo}>{t('common.cancel')}</button>
      </div>
    </div>
  );
}

const LevelPicker = ({ level, onPick, t }: { level: Level; onPick: (l: Level) => void; t: T }) => (
  <div className="lg-levels" role="group" aria-label={t('draughts.level')}>
    {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => onPick(l)}>{t(`draughts.${l}` as const)}</button>)}
  </div>
);

const BOT_NAMES = ['You', 'Bisi'];
/** A name the player typed, or nothing if it is one of the stand-ins (which are for playing the bot). */
const own = (n: string) => (BOT_NAMES.includes(n) ? '' : n);

function Setup({ setup, setSetup, onStart, onContinue, onLearn, t }: { setup: DraughtsSetup; setSetup: (s: DraughtsSetup) => void; onStart: () => void; onContinue: (() => void) | null; onLearn: () => void; t: T }) {
  const set = (patch: Partial<DraughtsSetup>) => setSetup({ ...setup, ...patch });
  const [a, b] = setup.names;
  const rename = (side: Side, name: string) => set({ names: side === 0 ? [name, b] : [a, name] });
  // The names stay with the people: playing second moves yours to gold, and two people on one phone are Green and Gold unless they say otherwise.
  const pickVs = (vs: 'bot' | 'two') => {
    if (vs === setup.vs) return;
    set(vs === 'two' ? { vs, names: [own(a), own(b)] } : { vs, names: setup.you === 0 ? [a || 'You', b || 'Bisi'] : [a || 'Bisi', b || 'You'] });
  };
  const pickYou = (you: Side) => { if (you !== setup.you) set({ you, names: [b, a] }); };
  return (
    <main className="screen light draughts-theme" style={{ paddingTop: 28 }} aria-label={t('draughts.setupTitle')}>
      <h1>{t('draughts.setupTitle')}</h1>
      <div className="btns" role="group" aria-label={t('draughts.opponent')}>
        <button className="chip" aria-pressed={setup.vs === 'bot'} onClick={() => pickVs('bot')}>{t('draughts.vsBot')}</button>
        <button className="chip" aria-pressed={setup.vs === 'two'} onClick={() => pickVs('two')}>{t('draughts.vsTwo')}</button>
      </div>
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('draughts.mode')}</b>
        <div className="btns" role="group" aria-label={t('draughts.mode')} style={{ flexWrap: 'wrap' }}>
          {(Object.keys(MODES) as Mode[]).map((m) => <button key={m} className="chip" aria-pressed={setup.mode === m} onClick={() => set({ mode: m })}>{t(`draughts.mode.${m}` as const)}</button>)}
        </div>
      </div>
      <Rules t={t} flying={rulesOf(setup).flying} v={rulesOf(setup)} />
      {setup.vs === 'bot' && (
        <div className="light-levels">
          <b style={{ fontSize: 14 }}>{t('draughts.youPlay')}</b>
          <div className="btns" role="group" aria-label={t('draughts.youPlay')}>
            <button className="chip" aria-pressed={setup.you === 0} onClick={() => pickYou(0)}>{t('draughts.first')}</button>
            <button className="chip" aria-pressed={setup.you === 1} onClick={() => pickYou(1)}>{t('draughts.second')}</button>
          </div>
        </div>
      )}
      {setup.mode === 'classic' && <>
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('draughts.kings')}</b>
        <div className="btns" role="group" aria-label={t('draughts.kings')}>
          <button className="chip" aria-pressed={setup.flying} onClick={() => set({ flying: true })}>{t('draughts.flying')}</button>
          <button className="chip" aria-pressed={!setup.flying} onClick={() => set({ flying: false })}>{t('draughts.stepping')}</button>
        </div>
      </div>
      <div className="light-levels">
        <b style={{ fontSize: 14 }}>{t('draughts.variants')}</b>
        <div className="btns" role="group" aria-label={t('draughts.variants')}>
          <button className="chip" aria-pressed={setup.backward} onClick={() => set({ backward: !setup.backward })}>{t('draughts.backward')}</button>
          <button className="chip" aria-pressed={setup.majority} onClick={() => set({ majority: !setup.majority })}>{t('draughts.majority')}</button>
        </div>
      </div>
      </>}
      <div className="card">
        {([0, 1] as const).map((side) => (
          <div className="row" key={side}>
            <span className="dot" style={{ background: SIDE_COLOR[side].fill }} aria-hidden="true" />
            <input className="name-input" value={setup.names[side]} maxLength={NAME_MAX} placeholder={t(colourKey(side))} aria-label={t('draughts.nameOf', { colour: t(colourKey(side)) })} onChange={(e) => rename(side, e.target.value)} />
          </div>
        ))}
      </div>
      {setup.vs === 'bot' && <div className="light-levels"><b style={{ fontSize: 14 }}>{t('draughts.level')}</b><LevelPicker level={setup.level} onPick={(level) => set({ level })} t={t} /></div>}
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        {onContinue && <button className="btn orange" onClick={onContinue}>{t('draughts.continue')}</button>}
        <button className={onContinue ? 'btn ghost' : 'btn orange'} style={onContinue ? { minHeight: 46 } : undefined} onClick={onStart}>{t('draughts.start')}</button>
        <button className="btn ghost" style={{ minHeight: 46 }} onClick={onLearn}>{t('ludo.learn')}</button>
        <Link href="/online#draughts" className="btn ghost" style={{ minHeight: 46 }}>{t('draughts.online')}</Link>
        <Link href="/host?game=draughts" className="btn ghost" style={{ minHeight: 46 }}>{t('home.wifi')}</Link>
        <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
      </div>
    </main>
  );
}

export default function DraughtsGame() {
  const t = useT();
  const [prefs, setPrefs] = useSettings();
  const [screen, setScreen] = useState<'loading' | 'resume' | 'setup' | 'learn' | 'play'>('loading');
  const [setup, setSetup] = useState<DraughtsSetup>(() => defaultSetup());
  const [g, setG] = useState<Draughts>(() => newGame());
  const [undo, setUndo] = useState<Draughts[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [resigning, setResigning] = useState(false);
  const [showOver, setShowOver] = useState(false);
  /** Back from an unfinished game to the setup screen: the game is kept and offered as Continue. */
  const [paused, setPaused] = useState(false);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const saved = loadDraughts();
    if (saved) { setSetup(saved.setup); setG(saved.g); setUndo(saved.undo); setScreen('resume'); return; }
    setSetup((s) => ({ ...s, names: [loadName() || s.names[0], s.names[1]] }));
    setScreen('setup');
  }, []);

  useEffect(() => { if (screen === 'play') saveDraughts({ g, setup, undo }); }, [g, setup, undo, screen]);

  const over = g.winner !== null || g.draw;
  const score = useMatchScore(screen === 'play', over, g.winner);
  // A finished game against the bot goes on the profile once (a draw counts as no win). Two people sharing a phone: nobody's record.
  const gameKey = useRef('');
  useEffect(() => {
    if (screen !== 'play' || !over || setup.vs !== 'bot') return;
    gameKey.current ||= `draughts:${Date.now()}`;
    if (recordGame(gameKey.current, g.winner === setup.you, 'draughts')) pushSoon();
  }, [screen, over]);
  const vsBot = setup.vs === 'bot';
  const mine = screen === 'play' && !over && (!vsBot || g.turn === setup.you);
  const perspective: Side = vsBot ? setup.you : flipped ? 1 : 0;
  const name = (side: Side) => setup.names[side].trim() || t(colourKey(side));

  const step = (s: Step) => {
    // Against the bot, remember the board before each of your turns (not each jump of a chain) so Undo can go back to it.
    if (vsBot && mine && g.chain === null) setUndo((u) => [...u, g].slice(-UNDO_MAX));
    const next = play(g, s);
    setG(next);
    playCue(next.winner !== null ? 'win' : s.over !== undefined ? 'cash' : 'hop');
  };

  // The bot answers a moment after the board settles, one step at a time (a chain of jumps is several steps).
  useEffect(() => {
    if (screen !== 'play' || over || mine || menu) return;
    const id = setTimeout(() => step(botStep(g, setup.level)), g.chain !== null ? CHAIN_MS : BOT_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, screen, over, mine, menu, setup.level]);

  // The piece that has to move is already picked: the only one that can, or the one in the middle of a jump.
  useEffect(() => {
    if (!mine) { setSelected(null); return; }
    const m = movablePieces(g);
    setSelected(m.length === 1 ? m[0]! : null);
  }, [g, mine]);

  // Let the last move finish sliding before the result covers the board.
  useEffect(() => {
    if (!over) { setShowOver(false); return; }
    const id = setTimeout(() => setShowOver(true), 700);
    return () => clearTimeout(id);
  }, [over]);

  const undoMove = () => {
    const back = undo[undo.length - 1];
    if (!back) return;
    setUndo(undo.slice(0, -1)); setG(back); setSelected(null);
  };

  const start = () => { gameKey.current = ''; if (setup.vs === 'bot') trackStart('draughts', { vs: 'bot', mode: setup.mode, players: 2 }); setG(newGame(rulesOf(setup).flying, rulesOf(setup))); setUndo([]); setSelected(null); setFlipped(false); setShowOver(false); setScreen('play'); };

  if (screen === 'loading') return <main className="screen dark draughts-theme" aria-label={t('draughts.title')} />;

  if (screen === 'resume') {
    return (
      <main className="screen light draughts-theme" style={{ paddingTop: 28 }} aria-label={t('draughts.title')}>
        <h1>{t('draughts.title')}</h1>
        <div className="btns spacer" style={{ flexDirection: 'column' }}>
          <button className="btn orange" autoFocus onClick={() => setScreen('play')}>{t('draughts.continue')}</button>
          <button className="btn ghost" style={{ minHeight: 46 }} onClick={() => { clearDraughts(); setScreen('setup'); }}>{t('draughts.new')}</button>
          <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
        </div>
      </main>
    );
  }

  if (screen === 'learn') return <DraughtsTutorial onDone={() => setScreen('setup')} />;

  if (screen === 'setup') {
    return <Setup setup={setup} setSetup={setSetup} onContinue={paused ? () => { setPaused(false); setScreen('play'); } : null} onStart={() => { setPaused(false); clearDraughts(); start(); }} onLearn={() => setScreen('learn')} t={t} />;
  }

  const steps = legalSteps(g);
  const targets = mine && selected !== null ? steps.filter((s) => s.from === selected) : [];
  const turnName = name(g.turn);
  let status: string;
  if (g.winner !== null) status = t('draughts.wins', { name: name(g.winner) });
  else if (g.draw) status = t('draughts.draw');
  else if (!mine) status = t('draughts.thinking', { name: turnName });
  else if (g.chain !== null) status = t('draughts.keepJumping');
  else if (mustCapture(g)) status = t('draughts.mustCapture');
  else status = vsBot ? t('draughts.yourTurn') : t('draughts.turnOf', { name: turnName });

  const onSquare = (i: number) => {
    if (!mine) return;
    const hit = targets.find((s) => s.to === i);
    if (hit) { step(hit); return; }
    if (movablePieces(g).includes(i)) setSelected((cur) => (cur === i ? null : i));
    else setSelected(null);
  };

  const sides: Side[] = [(1 - perspective) as Side, perspective]; // the far side on top, the near side below
  return (
    <main className="screen dark draughts-theme draughts-screen" aria-label={t('draughts.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={() => { if (over) clearDraughts(); else setPaused(true); setScreen('setup'); }}>{t('common.back')}</button>
        <h1>{t('draughts.title')}</h1>
        <button className="btn ghost small" onClick={() => setMenu(true)}>{t('pause.button')}</button>
      </header>
      {menu && <PauseMenu onResume={() => setMenu(false)} onNew={() => { setMenu(false); clearDraughts(); setScreen('setup'); }} newLabel={t('draughts.new')} />}

      <div className="lg-tools">
        <button className="chip" onClick={() => setShowRules(true)}>{t('draughts.rules')}</button>
        {vsBot && !over && <button className="chip" disabled={undo.length === 0} onClick={undoMove}>{t('draughts.undo')}</button>}
        {!over && <button className="chip" onClick={() => setResigning(true)}>{t('draughts.resign')}</button>}
        {!vsBot && <button className="chip" aria-pressed={flipped} onClick={() => setFlipped((f) => !f)}>{t('draughts.flip')}</button>}
        <button className="chip lg-sound" aria-pressed={prefs.sound} onClick={() => setPrefs({ sound: !prefs.sound })}>{t('settings.sound')}</button>
      </div>
      {vsBot && (
        <div className="lg-tools">
          <span className="lg-label">{t('draughts.level')}</span>
          <LevelPicker level={setup.level} onPick={(level) => setSetup({ ...setup, level })} t={t} />
        </div>
      )}

      <div className="lg-row"><PlayerPill side={sides[0]!} name={name(sides[0]!)} g={g} t={t} /></div>

      <div className="lg-board-wrap">
        <DraughtsBoard
          g={g} perspective={perspective} selected={mine ? selected : null} movable={mine ? movablePieces(g) : []} targets={targets} onSquare={onSquare}
          label={t('draughts.boardAria')}
          pieceLabel={(p, i) => t('draughts.pieceAria', { colour: t(colourKey(p.side)), kind: t(p.king ? 'draughts.king' : 'draughts.man'), square: squareName(i, sizeOf(g.board)) })}
          targetLabel={(s) => t(s.over !== undefined ? 'draughts.jumpTo' : 'draughts.moveTo', { square: squareName(s.to, sizeOf(g.board)) })}
        />
      </div>

      <div className="lg-row"><PlayerPill side={sides[1]!} name={name(sides[1]!)} g={g} t={t} /></div>

      <p className="lg-status" role="status" aria-live="polite">{status}</p>

      {showRules && <RulesDialog onClose={() => setShowRules(false)} t={t} flying={!!g.flying} variants={g} />}

      {resigning && <ResignDialog onYes={() => { setResigning(false); setG(resign(g, vsBot ? setup.you : g.turn)); }} onNo={() => setResigning(false)} t={t} />}

      {over && showOver && (
        <div className="overlay draughts-theme" role="dialog" aria-modal="true" aria-label={status}>
          <div className="inner">
            <h1>{status}</h1>
            <ScoreLine score={score} players={([0, 1] as const).map((s) => ({ id: s, name: name(s) }))} />
            {g.end !== 'none' && <p>{t(`draughts.end.${g.end}` as `draughts.end.${'wiped' | 'blocked' | 'resigned' | 'quiet'}`)}</p>}
            <button className="btn orange" onClick={() => { clearDraughts(); start(); }}>{t('draughts.again')}</button>
            {/* Back goes to Draughts' own start screen; the games list is one more Back from there. */}
            <button className="btn ghost" onClick={() => { clearDraughts(); setScreen('setup'); }}>{t('common.back')}</button>
          </div>
        </div>
      )}
    </main>
  );
}

export function PlayerPill({ side, name, g, t, tag }: { side: Side; name: string; g: Draughts; t: T; /** A short note after the piece count, such as "bot" or "away". */ tag?: string }) {
  const active = g.turn === side && g.winner === null && !g.draw;
  return (
    <div className={`lg-player${active ? ' active' : ''}`} style={{ ['--seat' as string]: SIDE_COLOR[side].fill }} aria-current={active ? 'true' : undefined}>
      <span className="lg-avatar" style={{ background: SIDE_COLOR[side].fill }} aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span className="lg-pname"><b>{name}</b><small>{t('draughts.pieces', { n: count(g, side) })}{tag ? ` · ${tag}` : ''}</small></span>
    </div>
  );
}
