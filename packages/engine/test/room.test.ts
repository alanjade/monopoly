import { describe, expect, it } from 'vitest';
import { RoomCore, draughts, ludo } from '../src';
import type { RoomIO, RoomSocket, RoomStorage, ServerMsg } from '../src';

/** A room with in-memory storage and fake sockets: no network, no timers. */
function harness(idleMs?: number, extra: Partial<RoomIO> = {}) {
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
  const io: RoomIO = { storage, sockets: () => [...sockets], registry: { upsert: async (e) => { listed.add(e.code); }, remove: async (c) => { listed.delete(c); } }, idleMs, botStepMs: 1, ...extra };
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

  describe('Draughts rooms', () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    async function draughtsRoom(extra: Partial<RoomIO> = {}) {
      const h = harness(undefined, extra); await h.core.setCode('DRA234');
      const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, game: 'draughts', public: true });
      const guest = h.connect(); await guest.say({ t: 'hello', name: 'Amaka' }); await guest.say({ t: 'ready', ready: true });
      return { h, host, guest };
    }
    type P = Awaited<ReturnType<typeof draughtsRoom>>['host'];
    const gameOf = (p: P) => p.last('dstate')!.g;
    const seatsOf = (p: P) => p.last('dstate')!.seats;
    /** The player who has `side`, whoever the server gave it to. */
    const sideOf = (r: { host: P; guest: P }, side: 0 | 1): P => (seatsOf(r.host)[side]!.id === r.host.last('welcome')!.id ? r.host : r.guest);
    const first = (g: draughts.Draughts) => draughts.legalSteps(g)[0]!;

    it('is listed as Draughts for two players, and refuses a third', async () => {
      const { h, host } = await draughtsRoom();
      expect(host.last('lobby')?.lobby).toMatchObject({ game: 'draughts', max: 2 });
      expect(h.listed.size).toBe(0); // full, so no longer listed
      const third = h.connect(); await third.say({ t: 'hello', name: 'Late' });
      expect(third.last('error')?.code).toBe('full');
    });

    it('starts with both players seated on opposite sides and Green to move', async () => {
      const r = await draughtsRoom();
      await r.host.say({ t: 'start' });
      for (const p of [r.host, r.guest]) {
        expect(gameOf(p)).toMatchObject({ turn: 0, winner: null, draw: false });
        expect(seatsOf(p).map((s) => s.name).sort()).toEqual(['Amaka', 'Tunde']);
      }
      expect(seatsOf(r.host)).toEqual(seatsOf(r.guest));
    });

    it('does not start with a player who is not ready, or twice', async () => {
      const h = harness(); await h.core.setCode('DRA234');
      const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, game: 'draughts' });
      const guest = h.connect(); await guest.say({ t: 'hello', name: 'Amaka' });
      await host.say({ t: 'start' });
      expect(host.last('error')?.code).toBe('not_ready');
      await guest.say({ t: 'ready', ready: true }); await host.say({ t: 'start' });
      const before = JSON.stringify(gameOf(host));
      await host.say({ t: 'start' });
      expect(host.last('error')?.code).toBe('started');
      expect(JSON.stringify(gameOf(host))).toBe(before);
    });

    it('plays by turns: the other player is refused, and so is a move the rules do not allow', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      const green = sideOf(r, 0), gold = sideOf(r, 1);
      const step = first(gameOf(green));
      await gold.say({ t: 'dmove', from: step.from, to: step.to });
      expect(gold.last('error')?.code).toBe('not_your_turn');
      await green.say({ t: 'dmove', from: step.from, to: step.from }); // goes nowhere
      expect(green.last('error')).toMatchObject({ code: 'bad_request' });
      await green.say({ t: 'dmove', from: 'a' as never, to: 3 });
      expect(green.last('error')?.code).toBe('bad_request');
      expect(gameOf(green).turns).toBe(0);
      await green.say({ t: 'dmove', from: step.from, to: step.to });
      expect(gameOf(gold)).toMatchObject({ turns: 1, turn: 1 });
      expect(gameOf(gold).board[step.to]).not.toBeNull();
      await green.say({ t: 'dmove', ...first(gameOf(green)) }); // it is Gold's turn now
      expect(green.last('error')?.code).toBe('not_your_turn');
    });

    it('keeps a jump going until the chain ends, for the same player', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      // Put a double jump on the board directly: the room only needs a stored game.
      const green = sideOf(r, 0);
      const board = draughts.newGame().board.map(() => null) as draughts.Draughts['board'];
      const sq = (n: string) => (8 - Number(n[1])) * 8 + 'abcdefgh'.indexOf(n[0]!);
      board[sq('c3')] = { id: 0, side: 0, king: false }; board[sq('d4')] = { id: 1, side: 1, king: false }; board[sq('f6')] = { id: 2, side: 1, king: false }; board[sq('a7')] = { id: 3, side: 1, king: false };
      r.h.data.set('dstate', { ...draughts.newGame(), board });
      await green.say({ t: 'dmove', from: sq('c3'), to: sq('e5') });
      expect(gameOf(green)).toMatchObject({ turn: 0, chain: sq('e5') });
      await sideOf(r, 1).say({ t: 'dmove', from: sq('a7'), to: sq('b6') });
      expect(sideOf(r, 1).last('error')?.code).toBe('not_your_turn');
      await green.say({ t: 'dmove', from: sq('e5'), to: sq('g7') });
      expect(gameOf(green)).toMatchObject({ turn: 1, chain: null });
    });

    it('plays a whole game to its end, one legal step at a time', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      const rand = (() => { let x = 7; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 2 ** 32; }; })();
      let steps = 0;
      for (; steps < 1500; steps++) {
        const g = gameOf(r.host);
        if (g.winner !== null || g.draw) break;
        await sideOf(r, g.turn).say({ t: 'dmove', ...draughts.botStep(g, g.turn === 0 ? 'medium' : 'easy', rand) });
      }
      const end = gameOf(r.host);
      expect(end.winner !== null || end.draw, `still going after ${steps} steps`).toBe(true);
      expect(gameOf(r.guest)).toEqual(end);
    });

    it('a player who resigns loses', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      await sideOf(r, 1).say({ t: 'resign' });
      expect(gameOf(r.host)).toMatchObject({ winner: 0, end: 'resigned' });
      await sideOf(r, 0).say({ t: 'dmove', from: 0, to: 1 });
      expect(sideOf(r, 0).last('error')).toBeDefined(); // the game is over
    });

    it('plays a step for a person who lets the clock run out, and after two misses a bot takes the seat', async () => {
      const r = await draughtsRoom({ draughtsMoveMs: 1 }); await r.host.say({ t: 'start' });
      const green = sideOf(r, 0), gold = sideOf(r, 1);
      await sleep(4); await r.h.core.alarm();                 // Green's clock ran out: a step is played for them
      expect(gameOf(green).turns).toBe(1);
      const goldMove = first(gameOf(gold));
      await gold.say({ t: 'dmove', from: goldMove.from, to: goldMove.to });  // Gold keeps up
      await sleep(4); await r.h.core.alarm();                 // Green misses again
      expect(gameOf(green).turns).toBe(3);
      expect(seatsOf(green)[0]!.bot).toBe(true);              // a bot now plays Green
      await sleep(4); await r.h.core.alarm();                 // ...and Gold's clock still has to be beaten
      expect(gameOf(green).turns).toBeGreaterThanOrEqual(3);
    });

    it('a bot plays the seat of a player who is away, one step per alarm, and they can come back', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      const away = sideOf(r, 0), stays = sideOf(r, 1);
      const awayId = seatsOf(away)[0]!.id, token = away.last('welcome')!.token;
      await r.h.core.closed(away.s, 1001); r.h.sockets.delete(away.s);
      // The host is whoever is still here; only the host can hand an away seat to a bot.
      const host = stays;
      await host.say({ t: 'bot', id: awayId });
      const before = JSON.stringify(gameOf(host));
      await sleep(4); await r.h.core.alarm();
      expect(JSON.stringify(gameOf(host))).not.toBe(before);
      expect(gameOf(host).turns).toBe(1);
      // They return with their token and take the seat back.
      const back = r.h.connect(); await back.say({ t: 'hello', name: 'Whoever', token });
      expect(back.last('welcome')?.id).toBe(awayId);
      expect(back.last('dstate')).toBeDefined();
      expect(seatsOf(back)[0]!.bot).toBe(false);
    });

    it('plays again with the sides swapped once both people have asked, and not before the game is over', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      await r.host.say({ t: 'rematch' });
      expect(r.host.last('error')?.code).toBe('bad_request'); // nothing has finished
      const before = seatsOf(r.host).map((s) => s.id);
      await sideOf(r, 1).say({ t: 'resign' });
      await r.host.say({ t: 'rematch' });
      expect(r.host.last('dstate')!.rematch).toEqual([r.host.last('welcome')!.id]);
      expect(gameOf(r.host).winner).toBe(0); // still the old game
      await r.guest.say({ t: 'rematch' });
      expect(gameOf(r.host)).toMatchObject({ turns: 0, winner: null });
      expect(r.host.last('dstate')!.rematch).toBeUndefined();
      expect(seatsOf(r.host).map((s) => s.id)).toEqual([...before].reverse());
    });

    it('does not let Monopoly or Ludo messages cross into a Draughts room', async () => {
      const r = await draughtsRoom(); await r.host.say({ t: 'start' });
      await r.host.say({ t: 'act', action: { type: 'ROLL' } });
      expect(r.host.last('error')).toBeDefined();
      await r.host.say({ t: 'lroll' });
      expect(r.host.last('error')).toBeDefined();
    });

    it('a Draughts move in a Monopoly room is refused', async () => {
      const h = harness(); await h.core.setCode('MON234');
      const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true });
      await a.say({ t: 'dmove', from: 1, to: 2 });
      expect(a.last('error')).toBeDefined();
    });
  });
});
