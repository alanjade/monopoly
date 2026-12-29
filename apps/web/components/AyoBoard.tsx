'use client';

import { useEffect, useState } from 'react';
import { ayo } from '@lagos/engine';
import { playCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';

export const DROP_MS = 260;

export interface Frame { pits: number[]; store: [number, number]; at: number }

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

export const moveCue = (g: ayo.Ayo) => playCue(g.winner !== null ? 'win' : g.quiet === 0 ? 'cash' : 'hop');

/** Plays through `frames` one seed at a time. `g` is the board they lead to, where any capture is taken. */
export function useFrames(g: ayo.Ayo, frames: Frame[], next: (rest: Frame[]) => void) {
  useEffect(() => {
    if (frames.length === 0) return;
    const id = setTimeout(() => {
      if (frames.length === 1) moveCue(g); else playCue('hop');
      next(frames.slice(1));
    }, DROP_MS);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frames]);
}

/** The twelve houses and both stores, with side `bottom`'s row nearest the player. */
export function AyoBoard({ g, frame, legal, onPick, names, active, bottom = 0 }: {
  g: ayo.Ayo; frame?: Frame; legal: number[]; onPick: (pit: number) => void; names: [string, string];
  /** Whose store is lit. */ active: ayo.Side | null; bottom?: ayo.Side;
}) {
  const t = useT();
  const pits = frame?.pits ?? g.pits;
  const top = (1 - bottom) as ayo.Side;
  const order = [...[5, 4, 3, 2, 1, 0].map((i) => top * 6 + i), ...[0, 1, 2, 3, 4, 5].map((i) => bottom * 6 + i)];
  const house = (i: number) => (
    <button key={i} disabled={!legal.includes(i)} onClick={() => onPick(i)} aria-label={t('ayo.house', { n: (i % 6) + 1, name: names[ayo.sideOf(i)], seeds: pits[i]! })}
      style={{ aspectRatio: '1', borderRadius: '50%', border: `3px solid ${legal.includes(i) ? '#FFD77A' : (frame ? frame.at === i : g.last === i) ? '#F0B23A' : '#3B2414'}`, position: 'relative', background: 'radial-gradient(circle at 50% 30%, #1C0F07, #4A2D18 75%)', boxShadow: 'inset 0 5px 8px #0009', color: '#F8EEDC', font: '700 22px sans-serif', padding: 0, outline: legal.includes(i) ? '2px solid #FFD77A66' : 'none', transform: frame?.at === i ? 'scale(1.1)' : 'none', transition: 'transform 0.15s' }}>
      {/* Up to 12 seeds are drawn; the number carries the exact count. */}
      {Array.from({ length: Math.min(pits[i]!, 12) }, (_, k) => {
        const a = k * 2.4, r = 9 + Math.sqrt(k) * 8.5;
        return <span key={k} className="ayo-seed" aria-hidden="true" style={{ left: `${50 + Math.cos(a) * r}%`, top: `${50 + Math.sin(a) * r}%` }} />;
      })}
      <b className="ayo-count">{pits[i]}</b>
    </button>
  );
  const store = (side: ayo.Side) => (
    <div className={`lg-player${active === side ? ' active' : ''}`}><span className="lg-pname"><b>{names[side]}</b><small>{t('ayo.seeds', { n: (frame?.store ?? g.store)[side] })}</small></span></div>
  );
  return (
    <>
      <div className="lg-row">{store(top)}</div>
      <div className="ayo-board" style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, padding: 10, borderRadius: 24, background: 'linear-gradient(170deg, #8A5328, #5A3318)', boxShadow: '0 6px 0 #2E1A0B' }}>
        {order.map(house)}
      </div>
      <div className="lg-row">{store(bottom)}</div>
    </>
  );
}
