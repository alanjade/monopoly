import { describe, expect, it } from 'vitest';
import { RoomCore, ludo } from '../src';
import type { RoomIO, RoomSocket, RoomStorage, ServerMsg } from '../src';

/** A room with in-memory storage and fake sockets: no network, no timers. */
function harness(idleMs?: number) {
  const data = new Map<string, unknown>();
  let alarm: number | null = null;
  const storage: RoomStorage = {
    get: async <T,>(k: string) => data.get(k) as T | undefined,
    put: async (a: string | Record<string, unknown>, b?: unknown) => { if (typeof a === 'string') data.set(a, structuredClone(b)); else for (const [k, v] of Object.entries(a)) data.set(k, structuredClone(v)); },
    delete: async (k: string) => { data.delete(k); },
    deleteAll: async () => { data.clear(); },
    setAlarm: async (at: number) => { alarm = at; },
    deleteAlarm: async () => { alarm = null; },
  } as RoomStorage;
  const sockets = new Set<RoomSocket>();
  const listed = new Set<string>();
  const io: RoomIO = { storage, sockets: () => [...sockets], registry: { upsert: async (e) => { listed.add(e.code); }, remove: async (c) => { listed.delete(c); } }, idleMs, botStepMs: 1 };
  const core = new RoomCore(io);
  const connect = () => {
    const got: ServerMsg[] = []; let note: { id?: number; saver?: boolean } | null = null;
    const s: RoomSocket = { send: (d) => got.push(JSON.parse(d)), close: () => {}, attach: (n) => { note = n; }, attachment: () => note };
    sockets.add(s);
    const say = (m: object) => core.message(s, JSON.stringify(m));
    return { s, got, say, last: <T extends ServerMsg['t']>(t: T) => [...got].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined };
  };
  return { core, data, sockets, connect, listed, get alarm() { return alarm; } };
}

describe('RoomCore', () => {
  it('refuses an unknown room, then lets someone create it and a friend join', async () => {
    const h = harness(); await h.core.setCode('ABC234');
    const stray = h.connect(); await stray.say({ t: 'hello', name: 'X' });
    expect(stray.last('error')?.code).toBe('not_found');
    const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, public: true });
    const guest = h.connect(); await guest.say({ t: 'hello', name: 'Amaka' });
    expect(host.last('lobby')?.lobby.members.map((m) => m.name)).toEqual(['Tunde', 'Amaka']);
    expect(JSON.stringify(host.last('lobby'))).not.toContain(guest.last('welcome')!.token);
    expect([...h.listed]).toEqual(['ABC234']);
  });

  it('starts a game, rejects a move out of turn and plays the right one', async () => {
    const h = harness(); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true });
    const b = h.connect(); await b.say({ t: 'hello', name: 'Amaka' });
    await b.say({ t: 'ready', ready: true });
    await a.say({ t: 'start' });
    const first = a.last('state')!.state.turn;
    const [mover, other] = first === 0 ? [a, b] : [b, a];
    await other.say({ t: 'act', action: { type: 'ROLL' } });
    expect(other.last('error')?.code).toBe('not_your_turn');
    await mover.say({ t: 'act', action: { type: 'ROLL' } });
    expect(a.last('state')!.state.log.some((l) => l.includes('rolled'))).toBe(true);
  });

  it('holds a dropped player’s seat on an alarm, and wipes an abandoned room', async () => {
    const h = harness(1); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true, public: true });
    await h.core.closed(a.s, 1001);
    h.sockets.delete(a.s); // the host forgets a socket once it is gone
    expect(h.alarm).not.toBeNull();
    await new Promise((r) => setTimeout(r, 5));
    await h.core.alarm();
    expect(h.data.size).toBe(0);
    expect(h.listed.size).toBe(0);
  });

  describe('Ludo rooms', () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    async function ludoRoom(n = 2) {
      const h = harness(); await h.core.setCode('LUD234');
      const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, game: 'ludo', public: true });
      const rest = [];
      for (let i = 1; i < n; i++) { const p = h.connect(); await p.say({ t: 'hello', name: `P${i}` }); await p.say({ t: 'ready', ready: true }); rest.push(p); }
      return { h, host, players: [host, ...rest] };
    }
    type P = Awaited<ReturnType<typeof ludoRoom>>['players'][number];
    const gameOf = (p: P) => p.last('lstate')!.g;

    it('seats four, is listed as Ludo, and refuses a fifth', async () => {
      const { h, host } = await ludoRoom(4);
      expect(host.last('lobby')?.lobby).toMatchObject({ game: 'ludo', max: 4 });
      expect(h.listed.size).toBe(0); // full, so no longer listed
      const fifth = h.connect(); await fifth.say({ t: 'hello', name: 'Late' });
      expect(fifth.last('error')?.code).toBe('full');
    });

    it('starts in the mode the host picks (Naija by default), with the first player to move', async () => {
      const a = await ludoRoom(2); await a.players[0]!.say({ t: 'start' });
      expect(gameOf(a.players[0]!)).toMatchObject({ mode: 'naija', turn: 0 });
      const b = await ludoRoom(2); await b.players[0]!.say({ t: 'start', mode: 'fasttrack' });
      expect(gameOf(b.players[0]!).mode).toBe('fasttrack');
      const c = await ludoRoom(2); await c.players[0]!.say({ t: 'start', mode: 'nonsense' as never });
      expect(gameOf(c.players[0]!).mode).toBe('naija');
    });

    it('plays by turns: only the player on the move can roll, and a move must be a legal one', async () => {
      const { h, players } = await ludoRoom(2);
      await players[0]!.say({ t: 'start', mode: 'flex' });
      const [mover, other] = [players[0]!, players[1]!];
      await other.say({ t: 'lroll' });
      expect(other.last('error')?.code).toBe('not_your_turn');
      await mover.say({ t: 'lmove', seat: 0, piece: 0, die: 6 }); // no dice yet
      expect(mover.last('error')?.code).toBe('not_your_turn');
      await mover.say({ t: 'lroll' });
      let g = gameOf(mover);
      expect(g.dice).not.toBeNull();
      await mover.say({ t: 'lroll' }); // the dice are already on the table
      expect(mover.last('error')?.code).toBe('not_your_turn');
      await mover.say({ t: 'lmove', seat: 3, piece: 0, die: 9 }); // nonsense
      expect(mover.last('error')?.code).toBe('not_your_turn');
      // Play on: whoever's turn it is rolls and plays the first legal step; unusable rolls pass by alarm.
      for (let i = 0; i < 200; i++) {
        g = gameOf(mover);
        if (g.winner !== null) break;
        const p = players[g.hands.indexOf(ludo.handOf(g, g.turn))]!;
        if (g.dice === null) await p.say({ t: 'lroll' });
        else if (ludo.stuck(g)) { await sleep(4); await h.core.alarm(); }
        else { const step = ludo.options(g)[0]!; await p.say({ t: 'lmove', ...step }); }
      }
      const end = gameOf(mover);
      expect(end.pieces.flat().some((p) => p !== -1)).toBe(true);
    });

    it('Naija: both dice can be used together on one piece', async () => {
      const { players } = await ludoRoom(2);
      await players[0]!.say({ t: 'start' });
      // Find a roll where a piece can take both dice: needs a six to leave the yard, so keep rolling a fresh room until one shows.
      let tried = 0;
      for (; tried < 300; tried++) {
        const r = await ludoRoom(2); await r.players[0]!.say({ t: 'start' });
        await r.players[0]!.say({ t: 'lroll' });
        const g = gameOf(r.players[0]!);
        if (ludo.sumMovable(g).length > 0) {
          const piece = ludo.sumMovable(g)[0]!;
          await r.players[0]!.say({ t: 'lsum', ...piece });
          expect(gameOf(r.players[0]!).left).toEqual([]);
          return;
        }
      }
      throw new Error('never rolled a six in 300 tries');
    });

    it('a player who resigns loses, and the last one standing wins', async () => {
      const { players } = await ludoRoom(2);
      await players[0]!.say({ t: 'start' });
      await players[1]!.say({ t: 'resign' });
      const g = gameOf(players[0]!);
      expect(g.winner).toBe(0);
    });

    it('a bot plays the seat of a player who is away, one step per alarm', async () => {
      const { h, players } = await ludoRoom(2);
      await players[0]!.say({ t: 'start' });
      await h.core.closed(players[0]!.s, 1001); h.sockets.delete(players[0]!.s); // the host leaves: the guest becomes host
      await players[1]!.say({ t: 'bot', id: 1 });
      const before = JSON.stringify(gameOf(players[1]!));
      await sleep(4); await h.core.alarm();
      expect(JSON.stringify(gameOf(players[1]!))).not.toBe(before);
    });

    it('does not let Monopoly messages cross into a Ludo room', async () => {
      const { players } = await ludoRoom(2);
      await players[0]!.say({ t: 'start' });
      await players[0]!.say({ t: 'act', action: { type: 'ROLL' } });
      expect(players[0]!.last('error')).toBeDefined();
    });
  });
});
