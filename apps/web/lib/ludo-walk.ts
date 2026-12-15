'use client';

import { useEffect, useState } from 'react';
import { HOME, LAST_TRACK, YARD, trackIndex } from './ludo';
import { motionAllowed } from './settings';
import { playCue } from './sound';
import type { Cue } from './sound';

/** What the board shows for one beat of a move, and the sound that goes with it. */
export interface Frame { pieces: number[][]; cue: Cue }

const HOP_MS = 140;
const CAPTURE_MS = 260;

/**
 * The beats of one move: the mover hops a square at a time, then anything it captured goes back to the yard.
 * Null when `next` is not one move on from `prev` (a new or resumed game), so the board should just jump.
 */
export function plan(prev: number[][], next: number[][], hands: number[][] = []): Frame[] | null {
  const changed = next.flatMap((row, s) => row.flatMap((to, i) => {
    const from = prev[s]?.[i];
    return from === undefined || from === to ? [] : [{ s, i, from, to }];
  }));
  const movers = changed.filter((c) => c.to > c.from);
  const mover = movers[0];
  if (movers.length !== 1 || !mover) return null;
  const captured = changed.filter((c) => c !== mover);
  if (captured.some((c) => c.to !== YARD)) return null;

  // Naija: a piece that captures goes straight home. It first lands on the opponent's cell (within one die), then goes home.
  let landing = mover.to;
  // One move covers up to both dice (12). The yard counts as one step short of the start square, plus the six it costs.
  const start = mover.from === YARD ? -1 : mover.from;
  // Nothing can be captured on a home square, so arriving there with a capture means it went home from the capture.
  const toHome = mover.to === HOME && captured.length > 0;
  if (toHome) {
    const hit = trackIndex(captured[0]!.s, captured[0]!.from);
    const found = hit === null ? undefined : Array.from({ length: 12 }, (_, k) => start + k + 1).find((pos) => pos <= LAST_TRACK && trackIndex(mover.s, pos) === hit);
    if (found === undefined) return null;
    landing = found;
  }
  // Out of the yard a piece gets to the start square, or up to a die beyond it; otherwise at most both dice.
  if (mover.from === YARD ? landing > 6 : landing - mover.from > 12) return null;

  const squares = Array.from({ length: landing - start }, (_, k) => start + k + 1);
  const frames: Frame[] = squares.map((pos) => ({
    pieces: prev.map((row, s) => (s === mover.s ? row.map((p, i) => (i === mover.i ? pos : p)) : row)),
    cue: 'hop',
  }));
  const hand = hands.find((h) => h.includes(mover.s)) ?? [mover.s];
  const arrived: Cue = hand.every((s) => next[s]!.every((p) => p === HOME)) ? 'win' : 'cash';
  if (!toHome && mover.to === HOME) frames[frames.length - 1]!.cue = arrived;
  if (toHome) {
    // The victim goes back to its house while the capturer is still on the cell, then the capturer goes home.
    const there = next.map((row, s) => (s === mover.s ? row.map((p, i) => (i === mover.i ? landing : p)) : row));
    frames.push({ pieces: there, cue: 'jail' }, { pieces: next, cue: arrived });
  } else if (captured.length) frames.push({ pieces: next, cue: 'jail' });
  return frames;
}

interface Walk { key: string; target: number[][]; shown: number[][]; queue: Frame[]; /** Sound owed for a move that was not animated. */ cue: Cue | null }

/** Where to draw the pieces while they walk to where the game says they are. */
export function useLudoWalk(pieces: number[][], hands: number[][]): { shown: number[][]; walking: boolean } {
  const key = JSON.stringify(pieces);
  const [walk, setWalk] = useState<Walk>(() => ({ key, target: pieces, shown: pieces, queue: [], cue: null }));

  // Adjusted during render, so there is never a frame where the piece has already jumped.
  let now = walk;
  if (walk.key !== key) {
    const frames = plan(walk.target, pieces, hands);
    now = frames && motionAllowed()
      ? { key, target: pieces, shown: walk.target, queue: frames, cue: null }
      : { key, target: pieces, shown: pieces, queue: [], cue: frames?.[frames.length - 1]!.cue ?? null };
    setWalk(now);
  }

  useEffect(() => { if (walk.cue) playCue(walk.cue); }, [walk.key, walk.cue]);

  useEffect(() => {
    const frame = walk.queue[0];
    if (!frame) return;
    const id = setTimeout(() => {
      playCue(frame.cue);
      setWalk((w) => ({ ...w, shown: frame.pieces, queue: w.queue.slice(1) }));
    }, frame.cue === 'jail' ? CAPTURE_MS : HOP_MS);
    return () => clearTimeout(id);
  }, [walk]);

  return { shown: now.shown, walking: now.queue.length > 0 };
}
