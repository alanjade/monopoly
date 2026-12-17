'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ayo } from '@lagos/engine';
import { NAME_MAX, loadName, recordGame } from '@/lib/profile';
import { pushSoon } from '@/lib/cloud';
import { playCue } from '@/lib/sound';
import { useSettings } from '@/lib/use-settings';
import { useT } from '@/lib/use-t';

const KEY = 'lagos-tycoon:ayo';
const BOT_MS = 900;
const DROP_MS = 260;
const LEVELS = ['easy', 'medium', 'hard'] as const;
const RULES = ['ayo.r.board', 'ayo.r.sow', 'ayo.r.capture', 'ayo.r.feed', 'ayo.r.win'] as const;

interface Frame { pits: number[]; store: [number, number]; at: number }

/** The board at each moment of a move: the house lifted, then one seed dropped at a time. Captures show once it ends. */
export function sowFrames(g: ayo.Ayo, pit: number): Frame[] {
  const pits = g.pits.slice();
  let seeds = pits[pit]!, at = pit;
  pits[pit] = 0;
  const out: Frame[] = [{ pits: pits.slice(), store: g.store, at }];
  while (seeds > 0) {
    at = (at + 1) % 12;
    if (at === pit) continue;
    pits[at]!++; seeds--;
    out.push({ pits: pits.slice(), store: g.store, at });
  }
  return out;
}

/** The person is side 0 against the bot; with two people on one phone both rows are live. */
interface Saved { g: ayo.Ayo; vs: 'bot' | 'two'; level: ayo.Level; names: [string, string] }

export function loadAyo(): Saved | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Saved | null;
    const g = s?.g;
    if (!s || !g || !Array.isArray(g.pits) || g.pits.length !== 12 || !Array.isArray(g.store) || g.winner !== null || g.draw
      || !LEVELS.includes(s.level) || !Array.isArray(s.names)) return null;
    return s;
  } catch { return null; }
}

function persist(s: Saved | null): void {
  try {
    if (!s || s.g.winner !== null || s.g.draw) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch { /* no storage: the game just is not saved */ }
}

export default function AyoGame() {
  const t = useT();
  const [s, setS] = useState<Saved>({ g: ayo.newGame(), vs: 'bot', level: 'medium', names: ['You', 'Bisi'] });
  const [playing, setPlaying] = useState(false);
  const [resume, setResume] = useState<Saved | null>(null);
  const gameKey = useRef('');
  const [prefs] = useSettings();
  const [frames, setFrames] = useState<Frame[]>([]);
  const frame = frames[0];
  const busy = frame !== undefined;
  const { g, vs, level, names } = s;
  const over = g.winner !== null || g.draw;
  const mine = playing && !over && !busy && (vs === 'two' || g.turn === 0);

  useEffect(() => {
    setResume(loadAyo());
    const me = loadName();
    if (me) setS((x) => ({ ...x, names: [me, x.names[1]] }));
  }, []);

  useEffect(() => { if (playing) persist(s); }, [s, playing]);

  const cue = (x: ayo.Ayo) => playCue(x.winner !== null ? 'win' : x.quiet === 0 ? 'cash' : 'hop');

  useEffect(() => {
    if (frames.length === 0) return;
    const id = setTimeout(() => {
      // The last frame gives way to the real board, where any capture is taken.
      if (frames.length === 1) cue(g); else playCue('hop');
      setFrames(frames.slice(1));
    }, DROP_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames]);

  const move = (pit: number) => {
    const next = ayo.play(g, pit);
    // With Reduce motion on, the move lands at once.
    const steps = prefs.reduceMotion ? [] : sowFrames(g, pit);
    setFrames(steps);
    if (steps.length === 0) cue(next);
    setS({ ...s, g: next });
  };

  useEffect(() => {
    if (!playing || over || busy || mine) return;
    const id = setTimeout(() => move(ayo.botMove(g, level)), BOT_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [g, playing, over, busy, mine, level]);

  // A finished game against the bot goes on the profile once.
  useEffect(() => {
    if (!playing || !over || vs !== 'bot') return;
    gameKey.current ||= `ayo:${Date.now()}`;
    if (recordGame(gameKey.current, g.winner === 0, 'ayo')) pushSoon();
  }, [playing, over]);

  const start = () => { gameKey.current = ''; setS({ ...s, g: ayo.newGame() }); setFrames([]); setPlaying(true); };
  const rules = <ul className="lg-rules">{RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul>;

  if (!playing) {
    return (
      <main className="screen light draughts-theme" style={{ paddingTop: 28 }} aria-label={t('ayo.title')}>
        <h1>{t('ayo.title')}</h1>
        {resume && <button className="btn orange" onClick={() => { setS(resume); setFrames([]); setPlaying(true); }}>{t('draughts.continue')}</button>}
        <div className="btns" role="group" aria-label={t('draughts.opponent')}>
          <button className="chip" aria-pressed={vs === 'bot'} onClick={() => setS({ ...s, vs: 'bot' })}>{t('draughts.vsBot')}</button>
          <button className="chip" aria-pressed={vs === 'two'} onClick={() => setS({ ...s, vs: 'two' })}>{t('draughts.vsTwo')}</button>
        </div>
        <div className="card">{rules}</div>
        <div className="card">
          {([0, 1] as const).map((side) => (
            <div className="row" key={side}>
              <input className="name-input" value={names[side]} maxLength={NAME_MAX} aria-label={`${t('ayo.player')} ${side + 1}`}
                onChange={(e) => setS({ ...s, names: side === 0 ? [e.target.value, names[1]] : [names[0], e.target.value] })} />
            </div>
          ))}
        </div>
        {vs === 'bot' && (
          <div className="lg-levels" role="group" aria-label={t('draughts.level')}>
            {LEVELS.map((l) => <button key={l} className="chip" aria-pressed={level === l} onClick={() => setS({ ...s, level: l })}>{t(`draughts.${l}` as const)}</button>)}
          </div>
        )}
        <div className="btns spacer" style={{ flexDirection: 'column' }}>
          <button className="btn orange" onClick={start}>{t('draughts.start')}</button>
          <Link href="/" className="btn ghost" style={{ minHeight: 46 }}>{t('common.back')}</Link>
        </div>
      </main>
    );
  }

  const legal = mine ? ayo.legalMoves(g) : [];
  const name = (side: ayo.Side) => names[side].trim() || `${t('ayo.player')} ${side + 1}`;
  const mover = (busy ? 1 - g.turn : g.turn) as ayo.Side;
  const status = busy ? t(vs === 'bot' && mover === 1 ? 'draughts.thinking' : 'draughts.turnOf', { name: name(mover) }) : g.winner !== null ? t('draughts.wins', { name: name(g.winner) }) : g.draw ? t('draughts.draw')
    : mine ? t('draughts.turnOf', { name: name(g.turn) }) : t('draughts.thinking', { name: name(g.turn) });
  const house = (i: number) => (
    <button key={i} disabled={!legal.includes(i)} onClick={() => move(i)} aria-label={t('ayo.house', { n: (i % 6) + 1, name: name(ayo.sideOf(i)), seeds: (frame?.pits ?? g.pits)[i]! })}
      style={{ aspectRatio: '1', borderRadius: '50%', border: `3px solid ${legal.includes(i) ? '#FFD23F' : (frame ? frame.at === i : g.last === i) ? '#F0B23A' : '#3B2414'}`, background: '#3B2414', color: '#F8EEDC', font: '700 22px sans-serif', padding: 0, transform: frame?.at === i ? 'scale(1.1)' : 'none', transition: 'transform 0.15s' }}>
      {(frame?.pits ?? g.pits)[i]}
    </button>
  );
  const store = (side: ayo.Side) => (
    <div className={`lg-player${mover === side && (busy || !over) ? ' active' : ''}`}><span className="lg-pname"><b>{name(side)}</b><small>{t('ayo.seeds', { n: (frame?.store ?? g.store)[side] })}</small></span></div>
  );

  return (
    <main className="screen dark draughts-theme" aria-label={t('ayo.title')}>
      <header className="lg-top">
        <button className="btn ghost small" onClick={() => { setResume(loadAyo()); setFrames([]); setPlaying(false); }}>{t('common.back')}</button>
        <h1>{t('ayo.title')}</h1>
        <button className="btn ghost small" onClick={start}>{t('draughts.new')}</button>
      </header>
      <div className="lg-row">{store(1)}</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, padding: 10, borderRadius: 24, background: '#6B3F1D' }}>
        {[11, 10, 9, 8, 7, 6, 0, 1, 2, 3, 4, 5].map(house)}
      </div>
      <div className="lg-row">{store(0)}</div>
      <p className="lg-status" role="status" aria-live="polite">{status}</p>
      {over && !busy && <button className="btn orange" onClick={start}>{t('draughts.again')}</button>}
      <details className="card" style={{ color: '#2A1A0E' }}><summary>{t('draughts.rules')}</summary>{rules}</details>
    </main>
  );
}
