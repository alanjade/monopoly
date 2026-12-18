import { describe, expect, it } from 'vitest';
import { DONE_LISTED_MS, IDLE_LISTED_MS, listed, newEvent, register, start, summary } from '../src/tournament-service';
import type { ListEntry } from '../src/tournament-service';

const entry = (name: string, state: ListEntry['state'], at: number): ListEntry => ({ name, title: name, game: 'draughts', players: 2, state, at });

describe('the public list of tournaments', () => {
  it('describes a tournament as open, playing or done', () => {
    let e = newEvent({ title: ' Lagos Open ', game: 'whot' });
    expect(summary(e, 'lagos-open')).toEqual({ name: 'lagos-open', title: 'Lagos Open', game: 'whot', players: 0, state: 'signup' });
    e = start(register(register(e, 'a', 'A'), 'b', 'B'), 0, () => 0.5);
    expect(summary(e, 'x')).toMatchObject({ players: 2, state: 'playing' });
    e.elim!.champion = 'a';
    expect(summary(e, 'x').state).toBe('done');
    const d = start(register(register(newEvent({ game: 'draughts' }), 'a', 'A'), 'b', 'B'), 0, () => 0.5);
    expect(summary(d, 'x').state).toBe('playing');
    d.bracket!.champion = 'a';
    expect(summary(d, 'x').state).toBe('done');
  });

  it('puts open ones first, then the ones being played, then the finished; newest first within each', () => {
    const now = 10_000_000;
    const out = listed([entry('old-done', 'done', now - 5), entry('older-open', 'signup', now - 100), entry('playing', 'playing', now - 50), entry('new-open', 'signup', now - 10)], now);
    expect(out.map((x) => x.name)).toEqual(['new-open', 'older-open', 'playing', 'old-done']);
    expect(out[0]).not.toHaveProperty('at');
  });

  it('drops a finished tournament after a day and an untouched one after a week', () => {
    const now = 10 * IDLE_LISTED_MS;
    const out = listed([entry('done-fresh', 'done', now - DONE_LISTED_MS + 1), entry('done-old', 'done', now - DONE_LISTED_MS), entry('idle-fresh', 'signup', now - IDLE_LISTED_MS + 1), entry('idle-old', 'playing', now - IDLE_LISTED_MS)], now);
    expect(out.map((x) => x.name).sort()).toEqual(['done-fresh', 'idle-fresh']);
  });

  it('shows at most 50', () => {
    const now = 1e9;
    expect(listed(Array.from({ length: 80 }, (_, i) => entry(`t${i}`, 'signup', now - i)), now)).toHaveLength(50);
  });
});
