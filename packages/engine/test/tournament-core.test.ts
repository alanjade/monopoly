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

describe('TournamentCore after a restart', () => {
  it('gives each open match a new room and a fresh no-show clock, and keeps the results so far', async () => {
    const t = setup();
    await t.call('create', 'u1', true, { game: 'draughts' });
    for (const [u, n] of [['u1', 'Tunde'], ['u2', 'Ada'], ['u3', 'Bisi'], ['u4', 'Chi']]) await t.call('join', u!, false, { name: n });
    await t.call('start', 'u1', true);
    const first = t.rooms.map((r) => r.room);
    expect(first).toHaveLength(2);
    // One match is played out; the other has one player in and is under way.
    const ids = ['u1', 'u2', 'u3', 'u4'];
    const rounds = (await t.call('', 'u1')).body.rounds as { players: number[] }[][];
    const [m0, m1] = [rounds[0]![0]!.players.map((i) => ids[i]!), rounds[0]![1]!.players.map((i) => ids[i]!)];
    await t.core.report('0:1', { type: 'arrive', userId: m1[0]! });
    for (let g = 0; g < 3; g++) await t.core.report('0:0', { type: 'result', winner: m0[0]!, tiebreak: null });

    t.rooms.length = 0;
    t.tick(10 * 60 * 1000);
    await t.core.restore();
    // Only the match still open gets a room again, with its old code, and the clock starts again from now.
    expect(t.rooms.map((r) => r.room)).toEqual([first[1]]);
    expect(t.storage.alarm).toBe(1_000_000 + 10 * 60 * 1000 + service.NO_SHOW_MS);
    // The result already in stays, and who had arrived is forgotten.
    const after = (await t.call('', m0[0]!)).body.rounds as { winner: number | null }[][];
    expect(after[0]![0]!.winner).toBe(ids.indexOf(m0[0]!));
    expect(after[0]![1]!.winner).toBeNull();
    expect(((await t.storage.get<service.Event>('event'))!.pairings['0:1']!.arrived)).toEqual([]);
  });

  it('keeps a match that had begun going when its room came back with its game, and starts the clock again when it did not', async () => {
    const storage = memory(); let clock = 1_000_000; let saved = true; let n = 0;
    const rooms: string[] = [];
    const core = new TournamentCore({ storage, now: () => clock, rand: () => (++n * 0.381966) % 1, openRoom: async (room) => { rooms.push(room); return true; }, hasRoom: () => saved });
    const call = (action: string, user: string) => core.handle({ method: 'POST', name: 'lagos-open', action, user, admin: true, body: { game: 'draughts', name: user } });
    await call('create', 'u1'); await call('join', 'u1'); await call('join', 'u2'); await call('start', 'u1');
    await core.report('0:0', { type: 'arrive', userId: 'u1' }); await core.report('0:0', { type: 'arrive', userId: 'u2' }); await core.report('0:0', { type: 'begin' });
    clock += 60 * 60 * 1000;
    await core.restore();
    expect((await storage.get<service.Event>('event'))!.pairings['0:0']!.deadline).toBeNull(); // no forfeit for a game under way
    saved = false;
    await core.restore();
    expect((await storage.get<service.Event>('event'))!.pairings['0:0']!.deadline).toBe(clock + service.NO_SHOW_MS); // room lost: a fresh clock
  });

  it('only lists a finished tournament again, with no new rooms', async () => {
    const t = setup();
    await t.call('create', 'u1', true, { game: 'draughts' });
    await t.call('join', 'u1', false, { name: 'Tunde' }); await t.call('join', 'u2', false, { name: 'Ada' });
    await t.call('start', 'u1', true);
    for (let g = 0; g < 3; g++) await t.core.report('0:0', { type: 'result', winner: 'u1', tiebreak: null });
    t.rooms.length = 0; t.lines.length = 0;
    await t.core.restore();
    expect(t.rooms).toEqual([]);
    expect(t.lines.at(-1)).toMatchObject({ state: 'done' });
  });
});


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
    await t.call('create', 'u1', true, { game: 'draughts' });
    for (const u of ['u1', 'u2', 'u3', 'u4']) await t.call('join', u, u === 'u1', { name: u });
    expect((await t.call('start', 'u1', true)).status).toBe(200);
    expect(t.rooms).toHaveLength(2);
    expect(t.rooms[0]!.match).toMatchObject({ tournament: 'lagos-open', game: 'draughts' });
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


describe('TournamentCore, Whot! last place out', () => {
  const join = async (t: ReturnType<typeof setup>, users: string[]) => {
    await t.call('create', 'u1', true, { game: 'whot' });
    for (const u of users) await t.call('join', u, u === 'u1', { name: u });
    return t.call('start', 'u1', true);
  };

  it('seats up to eight at a table, one room each', async () => {
    const t = setup();
    expect((await join(t, Array.from({ length: 9 }, (_, i) => `u${i + 1}`))).status).toBe(200);
    expect(t.rooms.map((r) => r.match.players.length).sort()).toEqual([4, 5]);
    expect(t.rooms.every((r) => r.match.format === 'table' && r.match.game === 'whot')).toBe(true);
    const v = (await t.call('', 'u1')).body;
    expect(v).toMatchObject({ format: 'table', started: true, rounds: null, champion: null });
    expect((v.tables as unknown[][])[0]).toHaveLength(2);
  });

  it('drops the last of each table, deals the rest again and names a champion with places', async () => {
    const t = setup();
    await join(t, ['u1', 'u2', 'u3']);
    expect(t.rooms).toHaveLength(1);
    const first = t.rooms[0]!.match.players.map((p) => p.userId);
    await t.core.report('0:0', { type: 'ranking', order: first });
    // Two left: a table of two, in a new room.
    expect(t.rooms).toHaveLength(2);
    const final = t.rooms[1]!.match.players.map((p) => p.userId);
    expect(final.sort()).toEqual(first.slice(0, 2).sort());
    const { over } = await t.core.report('1:0', { type: 'ranking', order: [first[1]!, first[0]!] });
    expect(over).toBe(true);
    const v = (await t.call('', 'u1')).body as { champion: number; places: { player: number; place: number }[] };
    const ids = ['u1', 'u2', 'u3'];
    expect(v.champion).toBe(ids.indexOf(first[1]!));
    expect(Object.fromEntries(v.places.map((p) => [ids[p.player], p.place]))).toEqual({ [first[1]!]: 1, [first[0]!]: 2, [first[2]!]: 3 });
    expect(t.lines.at(-1)).toMatchObject({ state: 'done' });
  });

  it('shows a room code only to the people at that table', async () => {
    const t = setup();
    await join(t, Array.from({ length: 9 }, (_, i) => `u${i + 1}`));
    const mine = t.rooms.find((r) => r.match.players.some((p) => p.userId === 'u1'))!;
    const tables = (await t.call('', 'u1')).body.tables as { room: string | null }[][];
    expect(tables[0]!.filter((x) => x.room !== null).map((x) => x.room)).toEqual([mine.room]);
  });

  it('puts out the players who do not come and lets the others play on in a new room', async () => {
    const t = setup();
    await join(t, ['u1', 'u2', 'u3', 'u4']);
    const old = t.rooms[0]!;
    const [a, b, c] = old.match.players.map((p) => p.userId) as [string, string, string];
    for (const u of [a, b, c]) await t.core.report('0:0', { type: 'arrive', userId: u });
    t.tick(service.NO_SHOW_MS + 1);
    await t.core.alarm();
    expect(t.rooms).toHaveLength(2);
    expect(t.rooms[1]!.room).not.toBe(old.room);
    expect(t.rooms[1]!.match.players.map((p) => p.userId).sort()).toEqual([a, b, c].sort());
    expect((await t.call('', a)).body.tables).toMatchObject([[{ spare: true }]]);
  });

  it('keeps its tables after a restart', async () => {
    const t = setup();
    await join(t, Array.from({ length: 9 }, (_, i) => `u${i + 1}`));
    const codes = t.rooms.map((r) => r.room).sort();
    t.rooms.length = 0; t.tick(60_000);
    await t.core.restore();
    expect(t.rooms.map((r) => r.room).sort()).toEqual(codes);
  });
});
