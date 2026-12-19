import { describe, expect, it } from 'vitest';
import { RoomCore, lagosDay, nextLagosMidnight, verdict } from '../src';
import type { RoomGate, RoomIO, RoomSocket, RoomStorage, ServerMsg } from '../src';

/** A fake gate: tokens look like "u:alice", the day's limit is `free` games (plus any bonus), counts live in a map. */
function fakeGate(free: number) {
  const finished = new Map<string, number>(); const bonus = new Map<string, number>();
  const calls = { finish: [] as string[], identify: 0, check: 0 }; let failFinish = false; let down = false;
  const gate: RoomGate = {
    identify: async (auth) => { calls.identify++; if (down) throw new Error('down'); return auth?.startsWith('u:') ? auth.slice(2) : null; },
    check: async (u) => { calls.check++; if (down) throw new Error('down'); return u === null ? { ok: true } : verdict(free, { finished: finished.get(u) ?? 0, bonus: bonus.get(u) ?? 0 }, 1_000); },
    finish: async (u) => { if (failFinish) throw new Error('db down'); calls.finish.push(u); finished.set(u, (finished.get(u) ?? 0) + 1); },
  };
  return { gate, finished, bonus, calls, failFinish: (v: boolean) => { failFinish = v; }, down: (v: boolean) => { down = v; } };
}

function harness(gate?: RoomGate, idleMs?: number) {
  const data = new Map<string, unknown>();
  const storage = {
    get: async (k: string) => data.get(k), put: async (a: string | Record<string, unknown>, b?: unknown) => { if (typeof a === 'string') data.set(a, structuredClone(b)); else for (const [k, v] of Object.entries(a)) data.set(k, structuredClone(v)); },
    delete: async (k: string) => { data.delete(k); }, deleteAll: async () => { data.clear(); }, setAlarm: async () => {}, deleteAlarm: async () => {},
  } as RoomStorage;
  const sockets = new Set<RoomSocket>();
  const io: RoomIO = { storage, sockets: () => [...sockets], registry: { upsert: async () => {}, remove: async () => {} }, idleMs, botStepMs: 1, gate };
  const core = new RoomCore(io);
  const connect = () => {
    const got: ServerMsg[] = []; let note: { id?: number; saver?: boolean } | null = null;
    const s: RoomSocket = { send: (d) => got.push(JSON.parse(d)), close: () => {}, attach: (n) => { note = n; }, attachment: () => note };
    sockets.add(s);
    return { s, got, say: (m: object) => core.message(s, JSON.stringify(m)), last: <T extends ServerMsg['t']>(t: T) => [...got].reverse().find((m) => m.t === t) as Extract<ServerMsg, { t: T }> | undefined };
  };
  return { core, data, sockets, connect };
}

/** A started two-player game: Tunde (host) and Amaka, each with the given sign-in. */
async function game(g: ReturnType<typeof harness>, a?: string, b?: string) {
  await g.core.setCode('ABC234');
  const host = g.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, auth: a });
  const guest = g.connect(); await guest.say({ t: 'hello', name: 'Amaka', auth: b });
  await guest.say({ t: 'ready', ready: true });
  await host.say({ t: 'start' });
  return { host, guest };
}

describe('Lagos day', () => {
  it('is UTC+1, and the count restarts at Lagos midnight', () => {
    const at = Date.UTC(2026, 11, 13, 23, 30); // 23:30 UTC = 00:30 on the 14th in Lagos
    expect(lagosDay(at)).toBe('2026-12-14');
    expect(lagosDay(Date.UTC(2026, 11, 13, 22, 59))).toBe('2026-12-13');
    expect(nextLagosMidnight(at)).toBe(Date.UTC(2026, 11, 14, 23, 0));
    expect(nextLagosMidnight(Date.UTC(2026, 11, 13, 22, 59))).toBe(Date.UTC(2026, 11, 13, 23, 0));
  });
  it('verdict: blocked at free + bonus, never when the limit is off', () => {
    expect(verdict(5, { finished: 4, bonus: 0 }, 0).ok).toBe(true);
    const v = verdict(5, { finished: 5, bonus: 0 }, 0);
    expect(v.ok).toBe(false);
    expect(verdict(5, { finished: 5, bonus: 1 }, 0).ok).toBe(true);
    expect(verdict(5, { finished: 6, bonus: 1 }, 0).ok).toBe(false);
    expect(verdict(0, { finished: 99, bonus: 0 }, 0).ok).toBe(true);
    if (!v.ok) expect(v.limit).toMatchObject({ used: 5, allowed: 5 });
  });
});

describe('daily limit in a room', () => {
  it('turns away a player who has used the day’s games, with the numbers, and lets others in', async () => {
    const f = fakeGate(2); f.finished.set('alice', 2);
    const h = harness(f.gate); await h.core.setCode('ABC234');
    const blocked = h.connect(); await blocked.say({ t: 'hello', name: 'Alice', create: true, auth: 'u:alice' });
    const err = blocked.last('error')!;
    expect(err.code).toBe('limit');
    expect(err.limit).toMatchObject({ used: 2, allowed: 2 });
    expect(blocked.last('welcome')).toBeUndefined();
    const ok = h.connect(); await ok.say({ t: 'hello', name: 'Bisi', create: true, auth: 'u:bisi' });
    expect(ok.last('welcome')).toBeDefined();
  });

  it('a bonus (an ad watched) opens one more game', async () => {
    const f = fakeGate(2); f.finished.set('alice', 2); f.bonus.set('alice', 1);
    const h = harness(f.gate); await h.core.setCode('ABC234');
    const c = h.connect(); await c.say({ t: 'hello', name: 'Alice', create: true, auth: 'u:alice' });
    expect(c.last('welcome')).toBeDefined();
  });

  it('guests and bad tokens pass (the app limits guests itself), and are never counted', async () => {
    const f = fakeGate(1); const h = harness(f.gate);
    const { host, guest } = await game(h, undefined, 'garbage');
    await guest.say({ t: 'resign' });
    expect(host.last('state')!.state.phase).toBe('over');
    expect(f.calls.finish).toEqual([]);
  });

  it('never blocks someone coming back to their own seat in a running game, even past the limit', async () => {
    const f = fakeGate(1); const h = harness(f.gate);
    const { host, guest } = await game(h, 'u:alice', 'u:bisi');
    const token = guest.last('welcome')!.token;
    f.finished.set('bisi', 5); // she is over the limit while the game runs
    await h.core.closed(guest.s, 1001); h.sockets.delete(guest.s);
    const back = h.connect(); await back.say({ t: 'hello', name: 'Amaka', token, auth: 'u:bisi' });
    expect(back.last('error')).toBeUndefined();
    expect(back.last('welcome')?.id).toBe(guest.last('welcome')!.id);
    expect(host.last('state')!.state.phase).not.toBe('over');
  });

  it('does not start the next game for someone who has since used up their games', async () => {
    const f = fakeGate(1); const h = harness(f.gate);
    await h.core.setCode('ABC234');
    const host = h.connect(); await host.say({ t: 'hello', name: 'Tunde', create: true, auth: 'u:alice' });
    const guest = h.connect(); await guest.say({ t: 'hello', name: 'Amaka', auth: 'u:bisi' });
    await guest.say({ t: 'ready', ready: true });
    f.finished.set('bisi', 1);
    await host.say({ t: 'start' });
    expect(guest.last('error')?.code).toBe('limit');
    expect(host.last('error')?.code).toBe('not_ready');
    expect(host.last('lobby')?.lobby.started).toBe(false);
    expect(h.data.get('state')).toBeUndefined();
  });

  it('counts each signed-in player once when a game finishes, and nobody else', async () => {
    const f = fakeGate(5); const h = harness(f.gate);
    const { host, guest } = await game(h, 'u:alice', 'u:bisi');
    expect(f.calls.finish).toEqual([]); // nothing counted while the game is running
    await guest.say({ t: 'resign' });   // two players: the other wins, the game is over
    expect(host.last('state')!.state.phase).toBe('over');
    expect([...f.calls.finish].sort()).toEqual(['alice', 'bisi']);
    await host.say({ t: 'chat', q: 0 }); await host.say({ t: 'resign' }); // later messages change nothing
    expect(f.finished.get('alice')).toBe(1); expect(f.finished.get('bisi')).toBe(1);
  });

  it('tells a player when the game just counted was their last free one, and nobody else', async () => {
    const f = fakeGate(2); f.finished.set('alice', 1); // Alice has one left, Bisi has two
    const h = harness(f.gate);
    const { host, guest } = await game(h, 'u:alice', 'u:bisi');
    expect(host.last('limit')).toBeUndefined();         // nothing while the game runs
    await guest.say({ t: 'resign' });
    expect(host.last('limit')?.limit).toMatchObject({ used: 2, allowed: 2 });
    expect(guest.last('limit')).toBeUndefined();        // Bisi has a game left: no notice
    expect(host.last('state')!.state.phase).toBe('over'); // and the finished game is still there to look at
    const sent = host.got.filter((m) => m.t === 'limit').length;
    await host.say({ t: 'chat', q: 0 });
    expect(host.got.filter((m) => m.t === 'limit')).toHaveLength(sent); // said once, not at every later message
  });

  it('says nothing about the limit to guests, or when the limit is off', async () => {
    const f = fakeGate(0); f.finished.set('alice', 40);
    const h = harness(f.gate);
    const { host, guest } = await game(h, 'u:alice', undefined);
    await guest.say({ t: 'resign' });
    expect(host.last('limit')).toBeUndefined();
    expect(guest.last('limit')).toBeUndefined();
  });

  it('counts a player who resigns at once, and the others when the game ends', async () => {
    const f = fakeGate(5); const h = harness(f.gate);
    await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'A', create: true, auth: 'u:alice' });
    const b = h.connect(); await b.say({ t: 'hello', name: 'B', auth: 'u:bisi' });
    const c = h.connect(); await c.say({ t: 'hello', name: 'C', auth: 'u:chidi' });
    for (const p of [b, c]) await p.say({ t: 'ready', ready: true });
    await a.say({ t: 'start' });
    await b.say({ t: 'resign' });
    expect(f.calls.finish).toEqual(['bisi']);          // counted the moment she left
    expect(a.last('state')!.state.phase).not.toBe('over');
    await c.say({ t: 'resign' });                        // now only Alice is left: she wins
    expect(a.last('state')!.state.phase).toBe('over');
    expect([...f.calls.finish].sort()).toEqual(['alice', 'bisi', 'chidi']);
  });

  it('does not count a room that never started', async () => {
    const f = fakeGate(5); const h = harness(f.gate, 1); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'A', create: true, auth: 'u:alice' });
    await h.core.closed(a.s, 1001); h.sockets.delete(a.s);
    await new Promise((r) => setTimeout(r, 5)); await h.core.alarm();
    expect(f.calls.finish).toEqual([]);
  });

  it('counts a started game that everyone walked away from', async () => {
    const f = fakeGate(5); const h = harness(f.gate, 1);
    const { host, guest } = await game(h, 'u:alice', 'u:bisi');
    for (const p of [host, guest]) { await h.core.closed(p.s, 1001); h.sockets.delete(p.s); }
    await new Promise((r) => setTimeout(r, 5)); await h.core.alarm();
    expect([...f.calls.finish].sort()).toEqual(['alice', 'bisi']);
    expect(h.data.size).toBe(0);
  });

  it('keeps trying when the count cannot be saved, and never counts twice', async () => {
    const f = fakeGate(5); const h = harness(f.gate); f.failFinish(true);
    const { host, guest } = await game(h, 'u:alice', 'u:bisi');
    await guest.say({ t: 'resign' });
    expect(f.calls.finish).toEqual([]);
    f.failFinish(false);
    await host.say({ t: 'chat', q: 1 }); // any later broadcast retries
    await h.core.alarm();
    expect([...f.calls.finish].sort()).toEqual(['alice', 'bisi']);
    await h.core.alarm();
    expect(f.calls.finish).toHaveLength(2);
  });

  it('lets play go on when the account service is down', async () => {
    const f = fakeGate(1); f.down(true); const h = harness(f.gate); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'A', create: true, auth: 'u:alice' });
    expect(a.last('welcome')).toBeDefined();
  });

  it('a room with no gate has no limit and counts nothing', async () => {
    const h = harness(undefined);
    const { host, guest } = await game(h, 'u:alice', 'u:bisi');
    await guest.say({ t: 'resign' });
    expect(host.last('state')!.state.phase).toBe('over');
  });

  it('never tells other players who someone is', async () => {
    const f = fakeGate(5); const h = harness(f.gate);
    const { host } = await game(h, 'u:alice', 'u:bisi');
    expect(JSON.stringify(host.got)).not.toMatch(/alice|bisi|userId/i);
  });
});

describe('requiring sign-in', () => {
  const need = () => { const f = fakeGate(2); f.gate.requireSignIn = true; return f; };

  it('turns a guest away and makes no room, but lets a signed-in player in', async () => {
    const h = harness(need().gate); await h.core.setCode('ABC234');
    const guest = h.connect(); await guest.say({ t: 'hello', name: 'Alice', create: true });
    expect(guest.last('error')!.code).toBe('sign_in');
    expect(guest.last('welcome')).toBeUndefined();
    const ok = h.connect(); await ok.say({ t: 'hello', name: 'Bisi', create: true, auth: 'u:bisi' });
    expect(ok.last('welcome')).toBeDefined();
  });

  it('never blocks a return to your own seat, and lets play go on when accounts are down', async () => {
    const f = need();
    const h = harness(f.gate); await h.core.setCode('ABC234');
    const first = h.connect(); await first.say({ t: 'hello', name: 'Bisi', create: true, auth: 'u:bisi' });
    const back = h.connect(); await back.say({ t: 'hello', name: 'Bisi', token: first.last('welcome')!.token });
    expect(back.last('welcome')).toBeDefined();
    f.down(true);
    const other = h.connect(); await other.say({ t: 'hello', name: 'Tunde' });
    expect(other.last('welcome')).toBeDefined();
  });
});
