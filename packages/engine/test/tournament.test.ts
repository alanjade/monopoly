import { describe, expect, it } from 'vitest';
import * as tm from '../src/tournament';

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

describe('tournament', () => {
  it('plays any field from 2 to 16 down to one champion', () => {
    for (let n = 2; n <= 16; n++) {
      let t = tm.createTournament('draughts', ids(n));
      let played = 0;
      for (let open = tm.openMatches(t); open.length; open = tm.openMatches(t)) {
        const { round, index, match } = open[0]!;
        t = tm.reportGame(t, round, index, match.players[0]!);
        played++;
      }
      expect(played).toBe(n - 1);
      expect(t.champion).not.toBeNull();
    }
  });

  it('is best of three for Whot! and swaps who starts', () => {
    let t = tm.createTournament('whot', ids(2));
    const a = t.rounds[0]![0]!.players[0]!;
    t = tm.reportGame(t, 0, 0, a);
    expect(t.champion).toBeNull();
    expect(tm.firstMover(t.rounds[0]![0]!)).toBe(1);
    expect(tm.reportGame(t, 0, 0, a).champion).toBe(a);
  });

  it('settles repeated draws and forfeits', () => {
    const t = tm.createTournament('draughts', ids(2));
    const [a, b] = t.rounds[0]![0]!.players as [string, string];
    const drawn = tm.reportGame(t, 0, 0, null);
    expect(tm.reportGame(drawn, 0, 0, null, b).champion).toBe(b);
    expect(tm.reportGame(drawn, 0, 0, null).champion).toBe(a);
    expect(tm.forfeit(t, 0, 0, a).champion).toBe(b);
    expect(() => tm.reportGame(t, 0, 0, 'stranger')).toThrow();
  });
});
