import { describe, expect, it } from 'vitest';
import { RoomCore, ayo, draughts, ludo, whot } from '../src';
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
  it('plays a finished online Ludo game again once both ask, with the seats rotated', async () => {
    const h = harness(); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true, game: 'ludo' });
    const b = h.connect(); await b.say({ t: 'hello', name: 'Amaka' });
    await b.say({ t: 'ready', ready: true });
    await a.say({ t: 'start' });
    const first = a.last('lstate')!.seats.map((s) => s.id);
    h.data.set('lstate', { ...(h.data.get('lstate') as ludo.Ludo), winner: 0 });
    await a.say({ t: 'rematch' });
    expect(b.last('lstate')!.rematch).toEqual([first[0]]);
    await b.say({ t: 'rematch' });
    const next = a.last('lstate')!;
    expect(next.g.winner).toBeNull();
    expect(next.seats.map((s) => s.id)).toEqual([first[1], first[0]]);
    expect(next.rematch).toBeUndefined();
    const ids = a.got.flatMap((m) => (m.t === 'gid' ? [m.id] : []));
    expect(new Set(ids).size).toBe(2);
  });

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

  describe('Ayò rooms', () => {
    async function ayoRoom(extra: Partial<RoomIO> = {}) {
      const h = harness(undefined, extra);
      const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, game: 'ayo' });
      const guest = h.connect(); await guest.say({ t: 'hello', name: 'Amaka' });
      await guest.say({ t: 'ready', ready: true });
      await host.say({ t: 'start' });
      const seats = host.last('astate')!.seats;
      const sideOf = (s: number) => (seats[s]!.name === 'Tunde' ? host : guest);
      return { h, host, guest, sideOf, game: () => host.last('astate')!.g };
    }

    it('seats two, takes turns, and refuses bad moves', async () => {
      const r = await ayoRoom();
      expect(r.game().pits).toEqual(ayo.newGame().pits);
      await r.sideOf(1).say({ t: 'amove', pit: 6 });
      expect(r.sideOf(1).last('error')?.code).toBe('not_your_turn');
      await r.sideOf(0).say({ t: 'amove', pit: 7 });
      expect(r.sideOf(0).last('error')?.code).toBe('bad_request');
      await r.sideOf(0).say({ t: 'amove', pit: 2 });
      expect(r.game()).toMatchObject({ turn: 1, last: 2 });
      await r.host.say({ t: 'dmove', from: 0, to: 1 });
      expect(r.host.last('error')?.code).toBe('bad_request');
    });

    it('resigning gives the other side the game, and both asking starts a rematch with sides swapped', async () => {
      const r = await ayoRoom();
      const first = r.host.last('astate')!.seats[0]!.id;
      await r.sideOf(0).say({ t: 'resign' });
      expect(r.game()).toMatchObject({ winner: 1, resigned: true });
      await r.host.say({ t: 'rematch' });
      expect(r.host.last('astate')!.rematch).toHaveLength(1);
      await r.guest.say({ t: 'rematch' });
      expect(r.game().winner).toBeNull();
      expect(r.host.last('astate')!.seats[1]!.id).toBe(first);
    });

    it('plays for someone who runs out of time', async () => {
      const r = await ayoRoom({ ayoMoveMs: 1 });
      await new Promise((done) => setTimeout(done, 5));
      await r.h.core.alarm();
      expect(r.game().turn).toBe(1);
    });
  });

  describe('Snakes and Ladders rooms', () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    async function snakesRoom(players = 3, extra: Partial<RoomIO> = {}) {
      const h = harness(undefined, extra);
      const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, game: 'snakes' });
      const ps = [host];
      for (const name of ['Amaka', 'Bisi', 'Chidi'].slice(0, players - 1)) { const p = h.connect(); await p.say({ t: 'hello', name }); await p.say({ t: 'ready', ready: true }); ps.push(p); }
      await host.say({ t: 'start' });
      return { h, host, ps, game: () => host.last('sstate')!.g, seats: () => host.last('sstate')!.seats };
    }

    it('seats up to four, and refuses a fifth', async () => {
      const r = await snakesRoom(4);
      expect(r.seats()).toHaveLength(4);
      const late = r.h.connect(); await late.say({ t: 'hello', name: 'Late' });
      expect(late.last('error')).toBeTruthy();
    });

    it('the room rolls the die, in turn: out of turn is refused, and a roll moves the right counter', async () => {
      const r = await snakesRoom(3);
      await r.ps[1]!.say({ t: 'sroll' });
      expect(r.ps[1]!.last('error')?.code).toBe('not_your_turn');
      await r.ps[0]!.say({ t: 'sroll' });
      const g = r.game();
      expect(g.last).toMatchObject({ seat: 0 });
      expect(g.pos[0]).toBe(g.last!.to);
      expect(g.turn).toBe(g.last!.die === 6 ? 0 : 1);
    });

    it('sends the same game to everyone and never lets the client choose the number', async () => {
      const r = await snakesRoom(2);
      await r.ps[0]!.say({ t: 'sroll', die: 6 } as never);
      expect(r.ps[1]!.last('sstate')!.g).toEqual(r.game());
    });

    it('a player who leaves is skipped and the last one left wins; with nobody to play against there is no rematch', async () => {
      const r = await snakesRoom(3);
      await r.ps[1]!.say({ t: 'resign' });
      expect(r.game().out).toEqual([false, true, false]);
      await r.ps[2]!.say({ t: 'resign' });
      expect(r.game().winner).toBe(0);
      await r.ps[1]!.say({ t: 'rematch' });
      expect(r.ps[1]!.last('error')?.code).toBe('bad_request'); // those who left are not at the next table
      await r.ps[0]!.say({ t: 'rematch' });
      expect(r.ps[0]!.last('error')?.code).toBe('bad_request');
      expect(r.game().winner).toBe(0);
    });

    it('after a game that was played to the end, everyone asking starts a new one at the same table', async () => {
      const r = await snakesRoom(3);
      await r.ps[2]!.say({ t: 'resign' }); // seat 2 leaves, the game goes on with two
      await r.h.data.set('sstate', { ...r.game(), winner: 1, pos: [40, 100] });
      await r.h.core.alarm();
      await r.ps[0]!.say({ t: 'rematch' });
      expect(r.host.last('sstate')!.rematch).toEqual([r.seats()[0]!.id]);
      await r.ps[1]!.say({ t: 'rematch' });
      expect(r.game().winner).toBeNull();
      expect(r.game().pos).toEqual([0, 0]);
      expect(r.seats()).toHaveLength(2);
    });

    it('a bot takes over a seat and rolls by itself; a person who is too slow is rolled for', async () => {
      const r = await snakesRoom(2, { snakesMoveMs: 1 });
      await sleep(5);
      await r.h.core.alarm();
      expect(r.game().last).toMatchObject({ seat: 0 });
    });

    it('does not let a Monopoly or Ludo message in', async () => {
      const r = await snakesRoom(2);
      await r.host.say({ t: 'lroll' });
      expect(r.host.last('error')).toBeTruthy();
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

    it('starts a classic game with the host\u2019s local rules, and ignores them in a preset mode', async () => {
      for (const [mode, expected] of [['classic', true], ['russian', undefined]] as const) {
        const r = await draughtsRoom();
        await r.host.say({ t: 'dmode', mode });
        await r.host.say({ t: 'drules', rules: { backward: true, majority: true } });
        await r.guest.say({ t: 'drules', rules: { backward: false, majority: false } }); // not the host
        expect(r.guest.last('lobby')?.lobby.draughtsRules).toEqual({ backward: true, majority: true });
        await r.host.say({ t: 'start' });
        expect(r.host.last('dstate')!.g.majority).toBe(expected);
      }
    });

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

  describe('Whot! rooms', () => {
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const card = (id: number, shape: whot.Card['shape'], n: number): whot.Card => ({ id, shape, n });
    async function whotRoom(players = 2, extra: Partial<RoomIO> = {}) {
      const h = harness(undefined, extra); await h.core.setCode('WHO234');
      const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, game: 'whot', public: true });
      const ps = [host];
      for (const name of ['Amaka', 'Bisi', 'Chidi', 'Dayo', 'Efe', 'Funmi', 'Gbenga'].slice(0, players - 1)) {
        const p = h.connect(); await p.say({ t: 'hello', name }); await p.say({ t: 'ready', ready: true }); ps.push(p);
      }
      return { h, host, ps };
    }
    type P = Awaited<ReturnType<typeof whotRoom>>['host'];
    const viewOf = (p: P) => p.last('wstate')!.v;
    const stored = (h: ReturnType<typeof harness>) => h.data.get('wstate') as whot.Whot;

    it('is listed as Whot! for eight players, and refuses a ninth', async () => {
      const { h, host } = await whotRoom(8);
      expect(host.last('lobby')?.lobby).toMatchObject({ game: 'whot', max: 8 });
      expect(h.listed.size).toBe(0); // full, so no longer listed
      const late = h.connect(); await late.say({ t: 'hello', name: 'Late' });
      expect(late.last('error')?.code).toBe('full');
    });

    it('lets a player who left come back after the game was won', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      const guest = r.ps[1]!;
      await r.h.core.closed(guest.s, 1001); r.h.sockets.delete(guest.s);
      const early = r.h.connect(); await early.say({ t: 'hello', name: 'Amaka' });
      expect(early.last('error')?.code).toBe('started'); // still being played
      r.h.sockets.delete(early.s);
      r.h.data.set('wstate', { ...stored(r.h), winner: 0 });
      const back = r.h.connect(); await back.say({ t: 'hello', name: 'Amaka' });
      expect(back.last('error')).toBeUndefined();
      expect(back.last('lobby')?.lobby).toMatchObject({ started: false });
      expect(r.host.last('lobby')?.lobby.members.map((m) => m.name)).toEqual(['Tunde', 'Amaka']);
      await back.say({ t: 'ready', ready: true }); await r.host.say({ t: 'start' });
      expect(back.last('wstate')?.v.winner).toBeNull();
    });

    it('the host sets the rules in the lobby, everyone sees them, a guest cannot, and Start uses them', async () => {
      const r = await whotRoom(2);
      await r.host.say({ t: 'wrules', rules: { passOn: false, defend3: true, replenish: false } });
      expect(r.host.last('lobby')?.lobby.whot).toEqual({ passOn: false, defend3: true, replenish: false });
      expect(r.ps[1]!.last('lobby')?.lobby.whot).toEqual({ passOn: false, defend3: true, replenish: false });
      await r.ps[1]!.say({ t: 'wrules', rules: { passOn: true, defend3: true, replenish: false } });
      expect(r.ps[1]!.last('error')?.code).toBe('not_host');
      await r.host.say({ t: 'start' });
      expect(stored(r.h).rules).toEqual({ passOn: false, defend3: true, replenish: false });
    });

    it('starts with the house rules the host chose (classic when none or rubbish is sent), and every player’s view carries them', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start', whot: { passOn: false, defend3: true, replenish: false } });
      expect(stored(r.h).rules).toEqual({ passOn: false, defend3: true, replenish: false });
      expect(r.host.last('wstate')?.v.rules).toEqual({ passOn: false, defend3: true, replenish: false });
      const q = await whotRoom(2); await q.host.say({ t: 'start', whot: { passOn: 'x' } as never });
      expect(stored(q.h).rules).toEqual({ passOn: true, defend3: true, replenish: false });
      const p = await whotRoom(2); await p.host.say({ t: 'start' });
      expect(stored(p.h).rules).toEqual({ passOn: true, defend3: true, replenish: false });
    });

    it('deals six each and shows every player their own cards and only counts for the rest', async () => {
      const r = await whotRoom(3); await r.host.say({ t: 'start' });
      const g = stored(r.h);
      r.ps.forEach((p, i) => {
        const v = viewOf(p);
        expect(v.seat).toBe(i);
        expect(v.hand).toEqual(g.hands[i]);
        expect(v.counts).toEqual([6, 6, 6]);
        expect(v.marketN).toBe(g.market.length);
        expect(Object.keys(v)).not.toContain('market');
        expect(v.hands).toBeNull();
        // Nothing else a player was sent holds another player's card.
        const others = g.hands.filter((_, j) => j !== i).flat().map((c) => c.id);
        const text = JSON.stringify(p.got.filter((m) => m.t === 'wstate'));
        for (const id of others) expect(text.includes(`"id":${id},"shape"`)).toBe(false);
      });
    });

    it('refuses a move out of turn or against the rules and plays a legal one', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      const g = whot.newGame(2, 5);
      r.h.data.set('wstate', { ...g, turn: 0, pile: [card(901, 'circle', 3)], hands: [[card(900, 'cross', 9), card(902, 'circle', 4)], [card(903, 'star', 7)]] });
      const [a, b] = r.ps as [P, P];
      await b.say({ t: 'wdraw' });
      expect(b.last('error')?.code).toBe('not_your_turn');
      await a.say({ t: 'wplay', card: 900 });
      expect(a.last('error')?.code).toBe('bad_request');
      await a.say({ t: 'wplay', card: 903 });                 // a card that is not in their hand
      expect(a.last('error')?.code).toBe('bad_request');
      await a.say({ t: 'wplay', card: 902 });
      expect(viewOf(b).top.id).toBe(902);
      expect(viewOf(b).turn).toBe(1);
      expect(viewOf(b).counts).toEqual([1, 1]);
      await b.say({ t: 'wdraw' });
      expect(viewOf(a).counts).toEqual([1, 2]);
      expect(viewOf(a).turn).toBe(0);
    });

    it('lets Whot ask for a shape and ignores a shape that is not one', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      const g = whot.newGame(2, 5);
      r.h.data.set('wstate', { ...g, turn: 0, pile: [card(901, 'circle', 3)], hands: [[card(900, 'whot', 20), card(902, 'cross', 9)], [card(903, 'star', 7)]] });
      await r.ps[0]!.say({ t: 'wplay', card: 900, want: 'square' });
      expect(viewOf(r.ps[1]!).want).toBe('square');
      r.h.data.set('wstate', { ...stored(r.h), turn: 0, want: null, hands: [[card(900, 'whot', 20), card(902, 'cross', 9)], [card(903, 'star', 7)]] });
      await r.ps[0]!.say({ t: 'wplay', card: 900, want: 'nonsense' as never });
      expect(viewOf(r.ps[1]!).want).toBe('cross'); // the shape they hold most of
    });

    it('shows everyone every hand once the game is won', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      const g = whot.newGame(2, 5);
      r.h.data.set('wstate', { ...g, turn: 0, pile: [card(901, 'circle', 3)], hands: [[card(902, 'circle', 4)], [card(903, 'star', 7)]] });
      await r.ps[0]!.say({ t: 'wplay', card: 902 });
      for (const p of r.ps) { expect(viewOf(p).winner).toBe(0); expect(viewOf(p).hands).toHaveLength(2); }
      await r.ps[1]!.say({ t: 'wdraw' });
      expect(r.ps[1]!.last('error')).toBeDefined(); // the game is over
    });

    it('plays for a person who lets the clock run out, and after two misses a bot takes the seat', async () => {
      const r = await whotRoom(2, { whotMoveMs: 1 }); await r.host.say({ t: 'start' });
      const before = JSON.stringify(stored(r.h));
      await sleep(4); await r.h.core.alarm();
      expect(JSON.stringify(stored(r.h))).not.toBe(before);
      for (let i = 0; i < 8 && !r.host.last('wstate')!.seats.some((s) => s.bot); i++) { await sleep(4); await r.h.core.alarm(); }
      expect(r.host.last('wstate')!.seats.some((s) => s.bot)).toBe(true);
    });

    it('a bot plays the seat of a player who is away, one move per alarm', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      const g = stored(r.h);
      const away = r.ps[g.turn]!, stays = r.ps[1 - g.turn]!;
      const awayId = away.last('welcome')!.id;
      await r.h.core.closed(away.s, 1001); r.h.sockets.delete(away.s);
      await stays.say({ t: 'bot', id: awayId });
      const before = JSON.stringify(stored(r.h));
      await sleep(4); await r.h.core.alarm();
      expect(JSON.stringify(stored(r.h))).not.toBe(before);
    });

    it('a player who resigns is out; the last one left wins', async () => {
      const r = await whotRoom(3); await r.host.say({ t: 'start' });
      await r.ps[2]!.say({ t: 'resign' });
      expect(viewOf(r.host).out).toEqual([false, false, true]);
      expect(viewOf(r.host).winner).toBeNull();
      expect(viewOf(r.host).counts[2]).toBe(0);
      await r.ps[1]!.say({ t: 'resign' });
      expect(viewOf(r.host)).toMatchObject({ winner: 0 });
      expect(viewOf(r.ps[1]!).hands).toHaveLength(3);
    });

    describe('game modes', () => {
      const classic = { passOn: true, defend3: true, replenish: false };
      it('the host picks the mode in the lobby: three or more players play it, two play classic, and rubbish is classic', async () => {
        const r = await whotRoom(3);
        await r.host.say({ t: 'wrules', rules: { ...classic, mode: 'knockout' } });
        expect(r.ps[2]!.last('lobby')?.lobby.whot).toEqual({ ...classic, mode: 'knockout' });
        await r.host.say({ t: 'start' });
        expect(stored(r.h).rules).toEqual({ ...classic, mode: 'knockout' });
        expect(stored(r.h)).toMatchObject({ round: 1 });
        expect(viewOf(r.ps[1]!)).toMatchObject({ round: 1, knocked: [], placed: [], roundEnd: null, standings: null });
        const two = await whotRoom(2);
        await two.host.say({ t: 'wrules', rules: { ...classic, mode: 'finish' } });
        await two.host.say({ t: 'start' });
        expect(stored(two.h).rules).toEqual(classic);
        const junk = await whotRoom(3);
        await junk.host.say({ t: 'wrules', rules: { mode: 'sudden death' } as never });
        expect(junk.host.last('lobby')?.lobby.whot).toEqual(classic);
        await r.ps[1]!.say({ t: 'wrules', rules: { ...classic, mode: 'finish' } });
        expect(r.ps[1]!.last('error')?.code).toBe('not_host');
      });

      it('knockout: a round ends, everyone sees the hands, and the next round is dealt after a pause', async () => {
        const r = await whotRoom(3, { whotRoundMs: 1 });
        await r.host.say({ t: 'wrules', rules: { ...classic, mode: 'knockout' } }); await r.host.say({ t: 'start' });
        r.h.data.set('wstate', { ...stored(r.h), turn: 0, pile: [card(901, 'circle', 3)], hands: [[card(902, 'circle', 4)], [card(903, 'square', 7)], [card(904, 'square', 9)]] });
        await r.ps[0]!.say({ t: 'wplay', card: 902 });
        for (const p of r.ps) {
          expect(viewOf(p)).toMatchObject({ winner: null, knocked: [2], round: 1, roundEnd: { winner: 0, eliminated: 2, totals: [0, 7, 9], closed: false } });
          expect(viewOf(p).hands).toHaveLength(3);
        }
        await r.ps[1]!.say({ t: 'wdraw' });
        expect(r.ps[1]!.last('error')).toBeDefined(); // between rounds nobody plays
        await sleep(4); await r.h.core.alarm();
        expect(viewOf(r.host)).toMatchObject({ round: 2, knocked: [2], roundEnd: null, winner: null, counts: [6, 6, 0] });
        expect(viewOf(r.host).hands).toBeNull();
        expect([0, 1]).toContain(viewOf(r.host).turn);
      });

      it('knockout: the last round names the champion and gives every place', async () => {
        const r = await whotRoom(3);
        await r.host.say({ t: 'wrules', rules: { ...classic, mode: 'knockout' } }); await r.host.say({ t: 'start' });
        r.h.data.set('wstate', { ...stored(r.h), knocked: [1], round: 2, turn: 2, pile: [card(901, 'circle', 3)], hands: [[card(902, 'square', 8)], [], [card(904, 'circle', 9)]] });
        await r.ps[2]!.say({ t: 'wplay', card: 904 });
        for (const p of r.ps) expect(viewOf(p)).toMatchObject({ winner: 2, knocked: [1, 0], standings: [2, 0, 1] });
      });

      it('finish order: a player who goes out is placed and the game goes on; the last one ends it', async () => {
        const r = await whotRoom(3);
        await r.host.say({ t: 'wrules', rules: { ...classic, mode: 'finish' } }); await r.host.say({ t: 'start' });
        r.h.data.set('wstate', { ...stored(r.h), turn: 0, pile: [card(901, 'circle', 3)], hands: [[card(902, 'circle', 4)], [card(903, 'circle', 7)], [card(904, 'star', 9), card(905, 'star', 2)]] });
        await r.ps[0]!.say({ t: 'wplay', card: 902 });
        expect(viewOf(r.ps[2]!)).toMatchObject({ placed: [0], winner: null, turn: 1, standings: null });
        await r.ps[0]!.say({ t: 'resign' }); // already out: nothing to leave
        expect(viewOf(r.host).out).toEqual([false, false, false]);
        await r.ps[1]!.say({ t: 'wplay', card: 903 });
        for (const p of r.ps) expect(viewOf(p)).toMatchObject({ placed: [0, 1], winner: 0, standings: [0, 1, 2] });
        expect(viewOf(r.ps[2]!).hands).toHaveLength(3);
      });

      it('a rematch keeps the game mode and starts a fresh game', async () => {
        const r = await whotRoom(3);
        await r.host.say({ t: 'wrules', rules: { ...classic, mode: 'knockout' } }); await r.host.say({ t: 'start' });
        r.h.data.set('wstate', { ...stored(r.h), winner: 0, knocked: [1, 2], round: 3 });
        for (const p of r.ps) await p.say({ t: 'rematch' });
        expect(stored(r.h).rules).toEqual({ ...classic, mode: 'knockout' });
        expect(viewOf(r.host)).toMatchObject({ winner: null, round: 1, knocked: [], counts: [6, 6, 6] });
      });
    });

    it('plays again with the same table once everyone has asked, the first seat passed on', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      await r.host.say({ t: 'rematch' });
      expect(r.host.last('error')?.code).toBe('bad_request'); // nothing has finished yet
      r.h.data.set('wstate', { ...stored(r.h), winner: 0 });
      const ids = r.h.data.get('seatIds') as number[];
      await r.host.say({ t: 'rematch' });
      expect(r.host.last('wstate')!.rematch).toEqual([ids[0]]);
      await r.ps[1]!.say({ t: 'rematch' });
      expect(viewOf(r.host)).toMatchObject({ winner: null, counts: [6, 6] });
      expect(r.h.data.get('seatIds')).toEqual([ids[1], ids[0]]);
      expect(r.host.last('wstate')!.rematch).toBeUndefined();
    });

    it('a player who has left does not hold up the rematch: a bot takes their seat', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      r.h.data.set('wstate', { ...stored(r.h), winner: 0 });
      const ids = r.h.data.get('seatIds') as number[];
      const away = r.ps[1]!;
      await r.h.core.closed(away.s, 1001); r.h.sockets.delete(away.s);
      await r.host.say({ t: 'rematch' });
      expect(viewOf(r.host)).toMatchObject({ winner: null, counts: [6, 6] });
      const lobby = r.h.data.get('lobby') as { members: { id: number; bot: unknown }[] };
      expect(lobby.members.find((m) => m.id === ids[1])!.bot).toBeTruthy();
    });

    it('a rematch already asked for starts when the only other player leaves', async () => {
      const r = await whotRoom(2); await r.host.say({ t: 'start' });
      r.h.data.set('wstate', { ...stored(r.h), winner: 0 });
      await r.host.say({ t: 'rematch' });
      expect(viewOf(r.host).winner).toBe(0);
      const away = r.ps[1]!;
      await r.h.core.closed(away.s, 1001); r.h.sockets.delete(away.s);
      expect(viewOf(r.host)).toMatchObject({ winner: null, counts: [6, 6] });
    });
  });
});
