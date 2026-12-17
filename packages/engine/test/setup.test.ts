import { describe, expect, it } from 'vitest';
import { LobbyError, cleanSetup, emptyLobby, join, setSetup, toPublic } from '../src/lobby';

describe('lobby settings', () => {
  const room = () => { const l = emptyLobby(); join(l, { name: 'Host' }, 'a'); join(l, { name: 'Guest' }, 'b'); return l; };

  it('shows the host’s choices to everyone in the lobby', () => {
    const l = room();
    setSetup(l, l.hostId!, { startCash: 2500, jackpot: true });
    expect(toPublic(l, 'ABC234').setup).toEqual({ ...cleanSetup({}), startCash: 2500, jackpot: true });
  });

  it('refuses a guest and cleans bad values', () => {
    const l = room();
    expect(() => setSetup(l, 2, {})).toThrow(LobbyError);
    setSetup(l, l.hostId!, { startCash: 999999, turnSeconds: 7, mode: 'x' });
    expect(l.setup).toMatchObject({ startCash: 5000, turnSeconds: 0, mode: 'naija' });
  });
});
