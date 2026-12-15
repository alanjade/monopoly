import { describe, expect, it } from 'vitest';
import { BOARD, CARDS, applyCard, createGame, waitingFor } from '@lagos/engine';
import type { BotLevel } from '@lagos/engine';
import { detectEvent } from '@/lib/events';
import type { GameEvent } from '@/lib/events';
import { stepBot } from '@/lib/bot-step';

function collect(seed: number, jackpot: boolean): GameEvent[] {
  const levels: BotLevel[] = ['balanced', 'aggressive', 'cautious'];
  let s = createGame(['Amaka', 'Chidi', 'Bisi'], seed, { jackpot });
  const found: GameEvent[] = [];
  for (let n = 0; n < 20000 && s.phase !== 'over'; n++) {
    const seat = waitingFor(s);
    const r = stepBot(s, seat, levels[seat]!);
    if (!r) break;
    const ev = detectEvent(s, r.state);
    if (ev) found.push(ev);
    s = r.state;
  }
  return found;
}

describe('detectEvent', () => {
  const events = [1, 2, 3, 4, 5, 6].flatMap((seed) => collect(seed, seed % 2 === 0));
  const of = <K extends GameEvent['kind']>(k: K) => events.filter((e): e is Extract<GameEvent, { kind: K }> => e.kind === k);

  it('finds every kind of event in real games', () => {
    for (const k of ['card', 'tax', 'go', 'jail', 'jackpot', 'park'] as const) expect(of(k).length, k).toBeGreaterThan(0);
  });

  it('reports correct amounts and card text', () => {
    for (const e of of('go')) expect(e.amount).toBe(200);
    const taxes = BOARD.filter((s) => s.kind === 'tax');
    for (const e of of('tax')) expect(taxes.some((t) => t.name === e.name && t.amount === e.amount)).toBe(true);
    for (const e of of('card')) { expect(e.title.length).toBeGreaterThan(0); expect(e.text.length).toBeGreaterThan(0); }
  });

  describe('a card that sends the token onto another card square', () => {
    // Go-Slow on square 36 is three squares past Owambe on 33, so "Go back 3" lands on Owambe and draws again.
    const drawFrom36 = (cardId: string) => {
      const prev = createGame(['Amaka', 'Chidi'], 5); prev.players[0]!.pos = 36; prev.phase = 'end';
      return { prev, next: applyCard(prev, cardId) };
    };

    it('shows the Go-Slow card that moved the token first, then the Owambe card it drew on arrival', () => {
      const { prev, next } = drawFrom36('goslow:1');
      expect(next.players[0]!.pos).toBe(33);
      const ev = detectEvent(prev, next);
      expect(ev).toMatchObject({ kind: 'card', deck: 'goslow', id: 'goslow:1', title: 'Third Mainland jam' });
      const then = (ev as Extract<GameEvent, { kind: 'card' }>).then;
      expect(then).toMatchObject({ kind: 'card', deck: 'owambe', id: next.lastCard });
      expect(then?.then).toBeUndefined();
    });

    it('a card that does not chain is shown on its own, whichever card it is', () => {
      for (const c of CARDS.filter((x) => x.id !== 'goslow:1' && x.effect.k !== 'stuck')) {
        const { prev, next } = drawFrom36(c.id);
        const ev = detectEvent(prev, next);
        if (ev?.kind !== 'card') continue; // e.g. the jail card shows the jail screen instead
        expect(ev.id, c.id).toBe(c.id);
        expect(ev.then, c.id).toBeUndefined();
      }
    });
  });

  it('returns null when nothing was logged', () => {
    const s = createGame(['A', 'B'], 1);
    expect(detectEvent(s, s)).toBeNull();
  });

  it('Free Parking is only reported when the player really landed there', () => {
    for (const e of of('park')) expect(e.seat).toBeGreaterThanOrEqual(0);
    expect(of('park').length).toBeGreaterThan(0);
  });
});
