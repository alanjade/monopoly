import type { GameState } from '@lagos/engine';
import type { Whot } from './whot';
import { loadSettings } from './settings';

export type Cue = 'roll' | 'buy' | 'pay' | 'cash' | 'card' | 'jail' | 'build' | 'bankrupt' | 'win' | 'hop';

/** Which sound the newest log lines call for, most important first. Works for bots as well as humans. */
export function cueFor(prev: GameState, next: GameState): Cue | null {
  if (next.phase === 'over' && prev.phase !== 'over') return 'win';
  const lines = next.log.slice(prev.log.length);
  if (lines.length === 0) return null;
  const has = (re: RegExp): boolean => lines.some((l) => re.test(l));
  if (has(/ is bankrupt$/)) return 'bankrupt';
  if (has(/ (goes to jail|rolled three doubles)$/)) return 'jail';
  if (has(/ drew "/)) return 'card';
  if (has(/ (wins the ₦\d+ Free Parking jackpot|passes GO)/)) return 'cash';
  if (has(/ (pays ₦\d+ |paid ₦\d+ |paid the ₦)/)) return 'pay';
  if (has(/ (bought |won .* for ₦)/)) return 'buy';
  if (has(/ (built on|sold a house on) /)) return 'build';
  if (has(/ rolled \d+ \+ \d+$/)) return 'roll';
  return null;
}

/** The sound for the move that just changed a Whot! table: a card laid, cards picked, a penalty, or the win. */
export function whotCue(prev: Whot, next: Whot): Cue | null {
  if (next.winner !== null && prev.winner === null) return 'win';
  if (next.roundEnd && !prev.roundEnd) return 'bankrupt'; // a player was knocked out
  if ((next.placed?.length ?? 0) > (prev.placed?.length ?? 0)) return 'buy'; // a player went out and has a place
  const e = next.last;
  if (!e || e === prev.last) return null;
  if (e.kind === 'penalty') return 'pay';
  if (e.kind === 'draw' || e.kind === 'market') return 'card';
  if (e.kind === 'play') return e.card && (e.card.shape === 'whot' || e.card.n === 1 || e.card.n === 8 || e.card.n === 14) ? 'cash' : e.card && (e.card.n === 2 || e.card.n === 5) ? 'jail' : 'hop';
  return null;
}

type Note = { f: number; t: number; d: number; type?: OscillatorType; v?: number };

const SOUNDS: Record<Cue, Note[]> = {
  hop: [{ f: 520, t: 0, d: 0.05, type: 'triangle', v: 0.1 }],
  roll: [140, 190, 160, 230, 200].map((f, k) => ({ f, t: k * 0.05, d: 0.04, type: 'square' as const, v: 0.12 })),
  buy: [{ f: 660, t: 0, d: 0.1 }, { f: 880, t: 0.09, d: 0.18 }],
  pay: [{ f: 440, t: 0, d: 0.1 }, { f: 330, t: 0.1, d: 0.2 }],
  cash: [{ f: 784, t: 0, d: 0.08 }, { f: 988, t: 0.08, d: 0.08 }, { f: 1319, t: 0.16, d: 0.24 }],
  card: [{ f: 520, t: 0, d: 0.07, type: 'triangle' }, { f: 780, t: 0.07, d: 0.14, type: 'triangle' }],
  jail: [{ f: 220, t: 0, d: 0.18, type: 'sawtooth', v: 0.1 }, { f: 165, t: 0.18, d: 0.3, type: 'sawtooth', v: 0.1 }],
  build: [{ f: 300, t: 0, d: 0.05, type: 'square', v: 0.1 }, { f: 300, t: 0.09, d: 0.05, type: 'square', v: 0.1 }, { f: 450, t: 0.18, d: 0.12 }],
  bankrupt: [{ f: 392, t: 0, d: 0.2 }, { f: 330, t: 0.2, d: 0.2 }, { f: 262, t: 0.4, d: 0.4 }],
  win: [523, 659, 784, 1047].map((f, k) => ({ f, t: k * 0.13, d: k === 3 ? 0.5 : 0.13 })),
};

let ctx: AudioContext | null = null;

/** Play a cue if the Sound setting is on. Sounds are synthesised, so there are no files to download. */
export function playCue(cue: Cue): void {
  try {
    if (!loadSettings().sound) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    for (const n of SOUNDS[cue]) {
      const osc = ctx.createOscillator(); const gain = ctx.createGain();
      osc.type = n.type ?? 'sine'; osc.frequency.value = n.f;
      const start = now + n.t; const peak = n.v ?? 0.18;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + n.d);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start); osc.stop(start + n.d + 0.02);
    }
  } catch { /* no audio on this device: play on silently */ }
}
