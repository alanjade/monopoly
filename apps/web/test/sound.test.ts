import { describe, expect, it } from 'vitest';
import { createGame, waitingFor } from '@lagos/engine';
import type { BotLevel } from '@lagos/engine';
import { cueFor } from '@/lib/sound';
import type { Cue } from '@/lib/sound';
import { stepBot } from '@/lib/bot-step';

describe('cueFor', () => {
  const seen = new Set<Cue>();
  const levels: BotLevel[] = ['balanced', 'aggressive', 'cautious'];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    let s = createGame(['Amaka', 'Chidi', 'Bisi'], seed, { jackpot: seed % 2 === 0 });
    for (let n = 0; n < 20000 && s.phase !== 'over'; n++) {
      const r = stepBot(s, waitingFor(s), levels[waitingFor(s)]!);
      if (!r) break;
      const c = cueFor(s, r.state); if (c) seen.add(c);
      s = r.state;
    }
  }

  it('picks a sound for every kind of move in real games', () => {
    for (const c of ['roll', 'buy', 'pay', 'cash', 'card', 'jail', 'build'] as Cue[]) expect(seen.has(c), c).toBe(true);
  });

  it('stays silent when nothing was logged', () => {
    const s = createGame(['A', 'B'], 1);
    expect(cueFor(s, s)).toBeNull();
  });
});

describe('whotCue', () => {
  it('has a sound for each kind of move', async () => {
    const { newGame, play, draw, botPick, whotCue } = await import('@/lib/whot').then(async (w) => ({ ...w, whotCue: (await import('@/lib/sound')).whotCue }));
    const cues = new Set<string | null>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      let g = newGame(3, seed);
      for (let n = 0; n < 400 && g.winner === null; n++) {
        const a = botPick(g, 'balanced');
        const next = a.type === 'play' ? play(g, a.card, a.want) : draw(g);
        cues.add(whotCue(g, next)); g = next;
      }
    }
    expect(cues.has('win')).toBe(true);
    expect(cues.has('card')).toBe(true);
    expect(cues.has('hop')).toBe(true);
    expect(cues.has('jail')).toBe(true);
    const g0 = newGame(2, 1);
    expect(whotCue(g0, g0)).toBeNull();
  });
});
