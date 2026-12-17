import { describe, expect, it } from 'vitest';
import { LOBBY_HOLD_MS, assertCanStart, disconnect, emptyLobby, expire, join } from '../src/lobby';

describe('rejoining a room before the game starts', () => {
  const room = () => { const l = emptyLobby(); join(l, { name: 'Host' }, 'a'); join(l, { name: 'Guest' }, 'b'); l.members[1]!.ready = true; return l; };

  it('keeps a dropped guest’s place, and the host cannot start without them', () => {
    const l = room();
    disconnect(l, 2, 1000);
    expect(() => assertCanStart(l, 1)).toThrow();
    expect(join(l, { token: 'b' }, 'new').reconnected).toBe(true);
    expect(l.members).toHaveLength(2);
  });

  it('keeps the room when the only player drops, for example to share the code', () => {
    const l = emptyLobby(); join(l, { name: 'Host' }, 'a');
    disconnect(l, 1, 1000);
    expect(join(l, { token: 'a' }, 'new').reconnected).toBe(true);
    expect(l.hostId).toBe(1);
  });

  it('frees the place after the hold, or at once when the player leaves', () => {
    const l = room();
    disconnect(l, 2, 1000);
    expire(l, 1000 + LOBBY_HOLD_MS);
    expect(l.members).toHaveLength(1);
    const m = room(); disconnect(m, 1, 1000, true);
    expect(m.members).toHaveLength(1);
    expect(m.hostId).toBe(2);
  });
});
