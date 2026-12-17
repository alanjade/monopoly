import { describe, expect, it } from 'vitest';
import { TournamentCore, lanGate, tournamentService as service } from '../src';
import type { MatchConfig, RoomStorage } from '../src';

function memory(): RoomStorage & { alarm: number | null } {
  const m = new Map<string, unknown>();
  const s = {
    alarm: null as number | null,
    async get(k: string) { return m.get(k) as never; },
    async put(a: string | Record<string, unknown>, b?: unknown) { if (typeof a === 'string') m.set(a, structuredClone(b)); else for (const [k, v] of Object.entries(a)) m.set(k, structuredClone(v)); },
    async delete(k: string) { m.delete(k); }, async deleteAll() { m.clear(); },
    async setAlarm(at: number) { s.alarm = at; }, async deleteAlarm() { s.alarm = null; },
  };
  return s as RoomStorage & { alarm: number | null };
}

function setup() {
  const storage = memory(); const rooms: { room: string; match: MatchConfig }[] = []; const lines: service.Summary[] = [];
  let clock = 1_000_000; let refuse = false; let n = 0;
  const core = new TournamentCore({
    storage, now: () => clock, rand: () => (++n * 0.381966) % 1, // varied, so two matches never get the same room code
    openRoom: async (room, match) => { if (refuse) return false; rooms.push({ room, match }); return true; },
    list: async (s) => { lines.push(s); },
  });
  const call = (action: string, user: string | null, admin = false, body: unknown = {}, method: 'GET' | 'POST' = action ? 'POST' : 'GET') => core.handle({ method, name: 'lagos-open', action, user, admin, body });
  return { core, storage, rooms, lines, call, tick: (ms: number) => { clock += ms; }, refuse: (v: boolean) => { refuse = v; } };
}

describe('TournamentCore', () => {
  it('lets only an organiser create and start, and a signed-in player join', async () => {
    const t = setup();
    expect((await t.call('create', null, true)).status).toBe(401);
    expect((await t.call('create', 'u2', false)).body.error).toBe('not_allowed');
    expect((await t.call('', 'u1')).status).toBe(404);
    expect((await t.call('create', 'u1', true, { title: 'Lagos Open', game: 'draughts', mode: 'naija' })).status).toBe(200);
    expect((await t.call('create', 'u1', true)).body.error).toBe('exists');
    await t.call('join', 'u1', true, { name: 'Tunde' }); await t.call('join', 'u2', false, { name: 'Ada' });
    expect((await t.call('start', 'u2', false)).body.error).toBe('not_allowed');
    const read = await t.call('', 'u2');
    expect(read.body).toMatchObject({ title: 'Lagos Open', game: 'draughts', mode: 'naija', you: 1, now: 1_000_000, admin: false });
    expect(t.lines.at(-1)).toMatchObject({ name: 'lagos-open', players: 2, state: 'signup' });
  });

  it('opens one room per match when it starts, and only once', async () => {
    const t = setup();
    await t.call('create', 'u1', true, { game: 'whot' });
    for (const u of ['u1', 'u2', 'u3', 'u4']) await t.call('join', u, u === 'u1', { name: u });
    expect((await t.call('start', 'u1', true)).status).toBe(200);
    expect(t.rooms).toHaveLength(2);
    expect(t.rooms[0]!.match).toMatchObject({ tournament: 'lagos-open', game: 'whot' });
    expect(t.rooms[0]!.match.players.map((p) => p.userId).sort()).toHaveLength(2);
    await t.core.alarm();
    expect(t.rooms).toHaveLength(2);
  });

  it('asks a room that refused again at the next save', async () => {
    const t = setup(); t.refuse(true);
    await t.call('create', 'u1', true, { game: 'draughts' });
    for (const u of ['u1', 'u2']) await t.call('join', u, u === 'u1', { name: u });
    await t.call('start', 'u1', true);
    expect(t.rooms).toHaveLength(0);
    t.refuse(false); await t.core.alarm();
    expect(t.rooms).toHaveLength(1);
  });

  it('plays a match through reports: arrive, result, champion', async () => {
    const t = setup();
    await t.call('create', 'u1', true, { game: 'draughts' });
    for (const u of ['u1', 'u2']) await t.call('join', u, u === 'u1', { name: u });
    await t.call('start', 'u1', true);
    const key = (await t.storage.get<service.Event>('event'))!.pairings && Object.keys((await t.storage.get<service.Event>('event'))!.pairings)[0]!;
    expect(t.storage.alarm).not.toBeNull(); // the no-show deadline
    await t.core.report(key, { type: 'arrive', userId: 'u1' }); await t.core.report(key, { type: 'arrive', userId: 'u2' });
    expect(t.storage.alarm).not.toBeNull(); // still waiting for the game to begin
    await t.core.report(key, { type: 'begin' });
    expect(t.storage.alarm).toBeNull();
    expect((await t.core.report(key, { type: 'result', winner: 'u2', tiebreak: null })).over).toBe(true);
    expect((await t.call('', 'u1')).body.champion).toBe(1);
    expect(t.lines.at(-1)!.state).toBe('done');
    expect((await t.core.report('9:9', { type: 'begin' })).over).toBe(true);
  });

  it('forfeits a player who does not come when the alarm fires', async () => {
    const t = setup();
    await t.call('create', 'u1', true, { game: 'draughts' });
    for (const u of ['u1', 'u2']) await t.call('join', u, u === 'u1', { name: u });
    await t.call('start', 'u1', true);
    const key = Object.keys((await t.storage.get<service.Event>('event'))!.pairings)[0]!;
    await t.core.report(key, { type: 'arrive', userId: 'u2' });
    t.tick(service.NO_SHOW_MS + 1); await t.core.alarm();
    expect((await t.call('', 'u2')).body.champion).toBe(1);
  });
});

describe('lanGate', () => {
  it('knows a phone by its ticket and nothing else', async () => {
    const g = lanGate();
    expect(await g.identify('lan:abcdEFGH1234')).toBe('lan:abcdEFGH1234');
    for (const bad of [undefined, '', 'abc', 'lan:short', 'Bearer lan:abcdEFGH1234', 'lan:abc def ghij']) expect(await g.identify(bad)).toBeNull();
    expect((await g.check(null)).ok).toBe(true);
    await expect(g.finish('lan:abcdEFGH1234')).resolves.toBeUndefined();
  });
});
