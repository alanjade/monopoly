'use client';

import { useCallback, useEffect, useState } from 'react';
import { BOARD, JAIL_INDEX } from '@lagos/engine';
import type { GameState } from '@lagos/engine';
import { motionAllowed } from './settings';

/** One thing a token does: wait `wait` ms, then move to `to` over `dur` ms. */
/** `hold` parks the token on a Chance / Community tile until the card has been read; `release` then lets it go on. */
export interface Step { to: number; wait: number; dur: number; kind: 'hop' | 'glide' | 'rest' | 'hold' }

const LEAD = 550; // the dice tumble first
const REST = 300; // a beat on the last tile before the next screen covers the board
const HOP = 190;
const CARD_BEAT = 350; // after the card is read, a short pause before the token moves on
const LONGEST = 2200; // long card moves speed up so they never take more than this

/** The squares between two places, one by one. */
function tiles(from: number, to: number): number[] {
  const ahead = (to - from + 40) % 40;
  const behind = 40 - ahead;
  // Only "go back 3" moves a token backwards; everything else runs clockwise. Exactly 3, because "Take the BRT" from the
  // Go-Slow square at 7 ends 2 squares behind it after a full lap, and must walk that lap and pass GO.
  const back = ahead > 0 && behind === 3;
  return Array.from({ length: back ? behind : ahead }, (_, k) => (from + (back ? -(k + 1) : k + 1) + 40) % 40);
}

/**
 * How a token gets from `from` to `to`. The engine only reports where it ended up, so a card or
 * Go to jail square the dice landed on is visited first. Going to jail is a straight slide.
 */
export function route(from: number, to: number, roll: number, jailed: boolean): Step[] {
  if (from === to) return [];
  const via = (from + roll) % 40;
  const stopOnTheWay = via !== to && via !== from && (BOARD[via]!.kind === 'gotojail' || BOARD[via]!.kind === 'card');
  const toJail = jailed && to === JAIL_INDEX;
  const path = stopOnTheWay ? [...tiles(from, via), ...(toJail ? [] : tiles(via, to))] : toJail ? [] : tiles(from, to);
  const dur = Math.max(70, Math.min(HOP, Math.round(LONGEST / Math.max(1, path.length))));
  const steps: Step[] = path.map((square) => ({ to: square, wait: dur, dur, kind: 'hop' }));
  // The token stops on the card tile so the card can be shown there, then carries on to where the card sends it.
  if (stopOnTheWay && BOARD[via]!.kind === 'card' && !toJail) {
    const at = steps.findIndex((x) => x.to === via);
    if (at >= 0) {
      steps.splice(at + 1, 0, { to: via, wait: 0, dur: 0, kind: 'hold' });
      const after = steps[at + 2]; if (after) after.wait = CARD_BEAT;
    }
  }
  if (toJail) steps.push({ to, wait: dur, dur: 450, kind: 'glide' });
  if (!steps.length) return [];
  steps[0]!.wait = LEAD;
  const last = steps[steps.length - 1]!;
  steps.push({ to, wait: last.dur + REST, dur: 0, kind: 'rest' });
  return steps;
}

interface Walk {
  key: string;
  target: number[];
  shown: number[];
  queue: Step[][];
  moves: (Step | null)[];
}

const still = (key: string, target: number[]): Walk => ({ key, target, shown: target, queue: target.map(() => []), moves: target.map(() => null) });

/** Where to draw each token while it walks to the square the game says it is on. */
export function useWalk(state: GameState | undefined): { positions: number[]; moves: (Step | null)[]; walking: boolean; paused: boolean; release: () => void } {
  const target = state?.players.map((p) => p.pos) ?? [];
  const key = target.join();
  const [walk, setWalk] = useState<Walk>(() => still(key, target));

  // Adjusted during render, so there is never a frame where the token has already jumped.
  let now = walk;
  if (walk.key !== key) {
    if (!state || walk.target.length !== target.length || !motionAllowed()) now = still(key, target);
    else {
      const tripled = state.log.slice(-3).some((l) => l.endsWith('rolled three doubles'));
      const roll = tripled ? 0 : state.dice[0] + state.dice[1];
      now = {
        ...walk, key, target,
        queue: walk.queue.map((q, i) => [...q, ...route(walk.target[i]!, target[i]!, roll, state.players[i]!.inJail)]),
      };
    }
    setWalk(now);
  }

  useEffect(() => {
    const seat = walk.queue.findIndex((q) => q.length > 0);
    if (seat < 0) return;
    const step = walk.queue[seat]![0]!;
    if (step.kind === 'hold') return; // waits for release()
    const timer = setTimeout(() => {
      setWalk((w) => ({
        ...w,
        shown: w.shown.map((p, i) => (i === seat ? step.to : p)),
        queue: w.queue.map((q, i) => (i === seat ? q.slice(1) : q)),
        moves: w.moves.map((m, i) => (i === seat ? (step.kind === 'rest' ? null : step) : m)),
      }));
    }, step.wait);
    return () => clearTimeout(timer);
  }, [walk]);

  const release = useCallback(() => {
    setWalk((w) => ({ ...w, queue: w.queue.map((q) => (q[0]?.kind === 'hold' ? q.slice(1) : q)) }));
  }, []);

  const paused = now.queue.some((q) => q[0]?.kind === 'hold');
  return { positions: now.shown, moves: now.moves, walking: now.queue.some((q) => q.length > 0), paused, release };
}
