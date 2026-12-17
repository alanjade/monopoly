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
