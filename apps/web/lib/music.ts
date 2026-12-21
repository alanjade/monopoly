/**
 * Background music, synthesised in the browser like the sound cues: an original four-bar afrobeat-style loop (kick, clap,
 * shaker, bass and a plucked tune over Am-F-C-G) with no audio files to download.
 */
export const BPM = 102;
export const STEPS_PER_BAR = 16;
export const BARS = 4;

export type Hit = { kind: 'kick' | 'clap' | 'shaker' | 'bass' | 'pluck'; f?: number; v: number };

const BASS = [110, 87.31, 130.81, 98];
const BASS_STEPS = [0, 3, 6, 10, 12];
const TUNE: [number, number][][] = [
  [[0, 440], [3, 523.25], [6, 659.25], [10, 587.33], [12, 523.25]],
  [[0, 523.25], [3, 440], [6, 523.25], [10, 698.46], [12, 523.25]],
  [[0, 659.25], [3, 523.25], [6, 392], [10, 523.25], [12, 659.25]],
  [[0, 587.33], [3, 493.88], [6, 587.33], [10, 783.99], [12, 587.33]],
];

/** What sounds on one sixteenth-note step of the loop (0 to 63). */
export function hitsAt(step: number): Hit[] {
  const bar = Math.floor(step / STEPS_PER_BAR) % BARS;
  const s = step % STEPS_PER_BAR;
  const out: Hit[] = [];
  if (s === 0 || s === 6 || s === 10) out.push({ kind: 'kick', v: s === 0 ? 0.9 : 0.6 });
  if (s === 4 || s === 12) out.push({ kind: 'clap', v: 0.5 });
  if (s % 2 === 0) out.push({ kind: 'shaker', v: s % 4 === 0 ? 0.35 : 0.2 });
  if (BASS_STEPS.includes(s)) out.push({ kind: 'bass', f: BASS[bar]!, v: 0.7 });
  const tune = TUNE[bar]!.find(([at]) => at === s);
  if (tune) out.push({ kind: 'pluck', f: tune[1], v: 0.45 });
  return out;
}

const LEVEL = 0.16; // quiet: it sits under the sound cues
const AHEAD = 0.3;  // seconds scheduled in advance
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let nextStep = 0;
let nextTime = 0;

function voice(c: AudioContext, h: Hit, at: number): void {
  const out = master!;
  if (h.kind === 'shaker' || h.kind === 'clap') {
    const src = c.createBufferSource(); src.buffer = noise;
    const filter = c.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = h.kind === 'clap' ? 1500 : 7000;
    const g = c.createGain(); const d = h.kind === 'clap' ? 0.12 : 0.04;
    g.gain.setValueAtTime(h.v * 0.5, at); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
    src.connect(filter).connect(g).connect(out); src.start(at); src.stop(at + d + 0.02);
    return;
  }
  const osc = c.createOscillator(); const g = c.createGain();
  let d = 0.2;
  if (h.kind === 'kick') {
    osc.type = 'sine'; osc.frequency.setValueAtTime(150, at); osc.frequency.exponentialRampToValueAtTime(45, at + 0.12); d = 0.22;
  } else if (h.kind === 'bass') {
    osc.type = 'triangle'; osc.frequency.value = h.f!; d = 0.22;
  } else {
    osc.type = 'triangle'; osc.frequency.value = h.f!; d = 0.28;
  }
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(h.v * 0.6, at + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
  osc.connect(g).connect(out); osc.start(at); osc.stop(at + d + 0.02);
}

function tick(): void {
  if (!ctx || !master) return;
  const stepLen = 60 / BPM / 4;
  while (nextTime < ctx.currentTime + AHEAD) {
    for (const h of hitsAt(nextStep)) voice(ctx, h, nextTime);
    nextStep = (nextStep + 1) % (STEPS_PER_BAR * BARS);
    nextTime += stepLen;
  }
}

const wake = () => { void ctx?.resume(); };

/** Start the loop. Browsers keep sound off until the person taps something, so it also starts on the first tap. */
export function startMusic(): void {
  try {
    if (timer) return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    master = ctx.createGain(); master.gain.setValueAtTime(0.0001, ctx.currentTime); master.gain.linearRampToValueAtTime(LEVEL, ctx.currentTime + 1.5);
    master.connect(ctx.destination);
    nextStep = 0; nextTime = ctx.currentTime + 0.1;
    timer = setInterval(tick, 80);
    wake();
    window.addEventListener('pointerdown', wake, { once: true });
    window.addEventListener('keydown', wake, { once: true });
  } catch { /* no audio on this device: play on silently */ }
}

export function stopMusic(): void {
  if (timer) { clearInterval(timer); timer = null; }
  try { master?.gain.cancelScheduledValues(0); master?.disconnect(); } catch { /* already gone */ }
  master = null;
}

/** Hold the music while the app is in the background, so it does not use the battery or play over something else. */
export function holdMusic(hold: boolean): void {
  try { if (!ctx) return; if (hold) void ctx.suspend(); else void ctx.resume(); } catch { /* ignore */ }
}
