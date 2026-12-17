import { describe, expect, it } from 'vitest';
import * as s from '../src/tournament-service';

const rand = () => 0.3;
const four = () => ['a', 'b', 'c', 'd'].reduce((e, id) => s.register(e, id, id), s.newEvent({ game: 'draughts' }));

describe('tournament service', () => {
  it('registers once, closes at the start and hides ids and other rooms', () => {
    expect(s.register(four(), 'a', 'again').players).toHaveLength(4);
    const e = s.start(four(), 0, rand);
    expect(() => s.register(e, 'x', 'x')).toThrow();
    const view = s.publicView(e, 'a');
    expect(view.rounds![0]!.filter((m) => m.room)).toHaveLength(1);
    expect(s.publicView(e, null).rounds![0]!.every((m) => m.room === null)).toBe(true);
  });

  it('tells only the two players when a no-show forfeits, and stops once the match has begun', () => {
    let e = s.start(four(), 1000, rand);
    const key = Object.keys(e.pairings)[0]!;
    const [p1, p2] = e.bracket!.rounds[0]![0]!.players as [string, string];
    const due = (who: string | null) => s.publicView(e, who).rounds![0]!.map((m) => m.due);
    expect(due(p1)).toContain(1000 + s.NO_SHOW_MS);
    expect(due(p1).filter((x) => x !== null)).toHaveLength(1);
    expect(due(null).every((x) => x === null)).toBe(true);
    e = s.begin(s.arrive(s.arrive(e, key, p1), key, p2), key);
    expect(due(p2).every((x) => x === null)).toBe(true);
  });

  it('forfeits the player who does not come and goes on to a champion', () => {
    let e = s.start(four(), 0, rand);
    const key = Object.keys(e.pairings)[0]!;
    const second = e.bracket!.rounds[0]![0]!.players[1]!;
    e = s.arrive(e, key, second);
    e = s.expire(e, s.NO_SHOW_MS, rand);
    expect(e.bracket!.rounds[0]![0]!.winner).toBe(second);
    e = s.expire(e, s.NO_SHOW_MS * 3, rand);
    expect(e.bracket!.champion).not.toBeNull();
    expect(s.nextDeadline(e)).toBeNull();
  });
});
