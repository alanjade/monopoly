import { describe, expect, it } from 'vitest';
import { LobbyError, cleanDraughtsRules, emptyLobby, setDraughtsRules, toPublic } from '../src/lobby';

describe('Draughts local rules in a room', () => {
  const lobby = () => ({ ...emptyLobby(), game: 'draughts' as const, hostId: 1 });

  it('keeps only real switches', () => {
    expect(cleanDraughtsRules({ backward: true, majority: 'yes', flying: false })).toEqual({ backward: true, majority: false });
    expect(cleanDraughtsRules(null)).toEqual({ backward: false, majority: false });
  });

  it('lets only the host set them, before the start', () => {
    const l = lobby();
    expect(() => setDraughtsRules(l, 2, { backward: true })).toThrow(LobbyError);
    setDraughtsRules(l, 1, { backward: true });
    expect(toPublic(l, 'ABCD').draughtsRules).toEqual({ backward: true, majority: false });
    l.started = true;
    setDraughtsRules(l, 1, { majority: true });
    expect(l.draughtsRules).toEqual({ backward: true, majority: false });
  });
});
