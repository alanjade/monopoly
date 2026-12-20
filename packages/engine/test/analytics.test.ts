import { describe, expect, it } from 'vitest';
import { HEALTH_EVENTS, MAX_BATCH, MAX_SECONDS, RoomCore, USAGE_EVENTS, USAGE_GAMES, cleanBatch, cleanEvent, cleanPath, healthPoint, usagePoint } from '../src';
import type { HealthEventName, HealthFields, RoomIO, RoomSocket, RoomStorage, ServerMsg } from '../src';

describe('usage events: only fixed words and numbers get through', () => {
  it('keeps a well-formed event whole', () => {
    const e = { name: 'game_finish', game: 'ludo', mode: 'naija', vs: 'online', result: 'win', players: 4, seconds: 612, lang: 'pcm', v: '0.1.0', standalone: true };
    expect(cleanEvent(e)).toEqual(e);
  });

  it('drops anything the schema has no place for: names, codes, emails, free text', () => {
    const e = cleanEvent({ name: 'game_start', game: 'whot', vs: 'bot', playerName: 'Tunde', room: 'KQ7M2X', email: 'a@b.ng', note: 'hello', ip: '1.2.3.4' })!;
    expect(e).toEqual({ name: 'game_start', game: 'whot', vs: 'bot' });
    expect(JSON.stringify(e)).not.toMatch(/Tunde|KQ7M2X|a@b\.ng|hello|1\.2\.3\.4/);
  });

  it('drops values outside the vocabulary instead of storing them', () => {
    expect(cleanEvent({ name: 'game_start', game: 'chess', vs: 'robot', mode: 'Tunde’s room', result: 'maybe', lang: 'fr', v: 'x'.repeat(40) })).toEqual({ name: 'game_start' });
    expect(cleanEvent({ name: 'game_finish', players: 0 })).toEqual({ name: 'game_finish' });
    expect(cleanEvent({ name: 'game_finish', players: 9, seconds: -1 })).toEqual({ name: 'game_finish' });
    expect(cleanEvent({ name: 'game_finish', players: 2.5, seconds: MAX_SECONDS + 1 })).toEqual({ name: 'game_finish' });
    expect(cleanEvent({ name: 'game_finish', players: '4', seconds: '60' })).toEqual({ name: 'game_finish' });
  });

  it('refuses events that are not events, and event names that are not ours', () => {
    for (const bad of [null, undefined, 3, 'game_start', [], {}, { name: 'purchase' }, { name: 7 }]) expect(cleanEvent(bad)).toBeNull();
    for (const name of USAGE_EVENTS) expect(cleanEvent({ name })).toEqual({ name });
  });

  it('cannot be made to carry a prototype or an odd key', () => {
    const e = cleanEvent(JSON.parse('{"name":"screen","__proto__":{"admin":true},"constructor":"x","path":"/ludo"}'))!;
    expect(e).toEqual({ name: 'screen', path: '/ludo' });
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });

  it('reduces any path to a known screen, so a room code or a tournament name never leaves the phone', () => {
    expect(cleanPath('/ludo')).toBe('/ludo');
    expect(cleanPath('/')).toBe('/');
    expect(cleanPath('')).toBe('/');
    expect(cleanPath('/room?code=KQ7M2X')).toBe('/room');
    expect(cleanPath('/join?code=KQ7M2X&game=ludo#x')).toBe('/join');
    expect(cleanPath('/tournament/lagos-open-2026')).toBe('/tournament');
    expect(cleanPath('/tournament/lagos-open-2026/')).toBe('/tournament');
    expect(cleanPath('/secret-admin-page')).toBe('/other');
    expect(cleanPath('/KQ7M2X')).toBe('/other');
    expect(cleanPath(42)).toBe('/other');
    expect(cleanEvent({ name: 'screen', path: '/room?code=KQ7M2X' })).toEqual({ name: 'screen', path: '/room' });
  });
});

describe('a batch of events', () => {
  const iid = '0123456789abcdef';
  it('needs a well-formed install id', () => {
    for (const bad of ['', 'xyz', '0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', 7, null, undefined]) expect(cleanBatch({ iid: bad, events: [{ name: 'app_open' }] })).toBeNull();
    expect(cleanBatch({ iid, events: [{ name: 'app_open' }] })).toEqual({ iid, events: [{ name: 'app_open' }] });
  });
  it('is refused if it is not a batch', () => {
    for (const bad of [null, 'x', 5, [], { iid }, { iid, events: 'app_open' }, { iid, events: {} }]) expect(cleanBatch(bad)).toBeNull();
  });
  it('drops the bad events and keeps the good, in order', () => {
    const b = cleanBatch({ iid, events: [{ name: 'app_open' }, { name: 'nope' }, null, { name: 'game_start', game: 'ayo' }] })!;
    expect(b.events.map((e) => e.name)).toEqual(['app_open', 'game_start']);
  });
  it(`takes at most ${MAX_BATCH} events, so one request stays under Cloudflare's 25 data points`, () => {
    const b = cleanBatch({ iid, events: Array.from({ length: 500 }, () => ({ name: 'screen', path: '/' })) })!;
    expect(b.events).toHaveLength(MAX_BATCH);
    expect(MAX_BATCH).toBeLessThanOrEqual(25);
  });
});

describe('how events are stored', () => {
  it('puts each field in a fixed column, and the install id in the index', () => {
    const p = usagePoint({ name: 'game_finish', game: 'draughts', mode: 'classic', vs: 'bot', result: 'loss', players: 2, seconds: 300, path: '/draughts', lang: 'yo', v: '0.1.0', standalone: true }, '0123456789abcdef');
    expect(p.indexes).toEqual(['0123456789abcdef']);
    expect(p.blobs).toEqual(['game_finish', 'draughts', 'classic', 'bot', 'loss', 'yo', '/draughts', '', '0.1.0']);
    expect(p.doubles).toEqual([2, 300, 1]);
  });
  it('stores a missing field as empty or zero, and keeps `how` and `kind` in one column', () => {
    expect(usagePoint({ name: 'app_open' }, '0123456789abcdef')).toEqual({ indexes: ['0123456789abcdef'], blobs: ['app_open', '', '', '', '', '', '', '', ''], doubles: [0, 0, 0] });
    expect(usagePoint({ name: 'invite_share', how: 'copy' }, '0123456789abcdef').blobs[7]).toBe('copy');
    expect(usagePoint({ name: 'error', kind: 'js' }, '0123456789abcdef').blobs[7]).toBe('js');
  });
  it('is small: nine blobs and three numbers, far inside Cloudflare’s 20 and 20', () => {
    const p = usagePoint({ name: 'app_open' }, '0123456789abcdef');
    expect(p.blobs.length).toBeLessThanOrEqual(20);
    expect(p.doubles.length).toBeLessThanOrEqual(20);
    for (const g of USAGE_GAMES) expect(cleanEvent({ name: 'game_start', game: g })!.game).toBe(g);
  });
  it('health points are named by the event, and drop a detail that is not a plain word', () => {
    expect(healthPoint('room_start', { game: 'ludo', players: 4 })).toEqual({ indexes: ['room_start'], blobs: ['room_start', 'ludo', ''], doubles: [4, 1] });
    expect(healthPoint('room_error', { detail: 'not_your_turn' }).blobs).toEqual(['room_error', '', 'not_your_turn']);
    expect(healthPoint('room_error', { detail: 'Tunde said: KQ7M2X!', game: 'Ludo Room 1' }).blobs).toEqual(['room_error', '', '']);
    expect(healthPoint('events_in', { n: 12 }).doubles).toEqual([0, 12]);
    for (const n of HEALTH_EVENTS) expect(healthPoint(n).blobs[0]).toBe(n);
  });
});

/** A room with in-memory storage, like room.test.ts, that records what it counts. */
function counted() {
  const data = new Map<string, unknown>();
  const storage = {
    get: async (k: string) => data.get(k), delete: async (k: string) => { data.delete(k); }, deleteAll: async () => { data.clear(); },
    put: async (a: string | Record<string, unknown>, b?: unknown) => { if (typeof a === 'string') data.set(a, structuredClone(b)); else for (const [k, v] of Object.entries(a)) data.set(k, structuredClone(v)); },
    setAlarm: async () => {}, deleteAlarm: async () => {},
  } as unknown as RoomStorage;
  const seen: Array<[HealthEventName, HealthFields | undefined]> = [];
  const sockets = new Set<RoomSocket>();
  const io: RoomIO = { storage, sockets: () => [...sockets], registry: { upsert: async () => {}, remove: async () => {} }, botStepMs: 1, metric: (n, f) => { seen.push([n, f]); } };
  const core = new RoomCore(io);
  const connect = () => {
    const got: ServerMsg[] = []; let note: { id?: number; saver?: boolean } | null = null;
    const s: RoomSocket = { send: (d) => got.push(JSON.parse(d)), close: () => {}, attach: (n) => { note = n; }, attachment: () => note };
    sockets.add(s);
    return { say: (m: object) => core.message(s, JSON.stringify(m)), got };
  };
  return { core, seen, connect, io };
}

describe('the room counts what it does', () => {
  it('counts a join, a start and an error, with the game and no names or codes', async () => {
    const h = counted(); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true, game: 'ludo' });
    const b = h.connect(); await b.say({ t: 'hello', name: 'Amaka' });
    await b.say({ t: 'ready', ready: true });
    await a.say({ t: 'start' });
    await b.say({ t: 'start' }); // not the host
    expect(h.seen.map(([n]) => n)).toEqual(['room_join', 'room_join', 'room_start', 'room_error']);
    expect(h.seen[2]![1]).toEqual({ game: 'ludo', players: 2 });
    expect(h.seen[3]![1]).toEqual({ detail: expect.stringMatching(/^[a-z_]+$/) });
    expect(JSON.stringify(h.seen)).not.toMatch(/Tunde|Amaka|ABC234/);
  });

  it('a room from before there were other games is a Lagos Tycoon (monopoly) room', async () => {
    const h = counted(); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true });
    const b = h.connect(); await b.say({ t: 'hello', name: 'Amaka' });
    await b.say({ t: 'ready', ready: true });
    await a.say({ t: 'start' });
    expect(h.seen.find(([n]) => n === 'room_start')![1]).toMatchObject({ game: 'monopoly', players: 2 });
  });

  it('a rejoin is not counted as a new join', async () => {
    const h = counted(); await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true });
    const w = a.got.find((m) => m.t === 'welcome') as Extract<ServerMsg, { t: 'welcome' }>;
    const again = h.connect(); await again.say({ t: 'hello', name: 'Tunde', token: w.token });
    expect(h.seen.filter(([n]) => n === 'room_join')).toHaveLength(1);
  });

  it('a counting hook that throws never stops the game', async () => {
    const h = counted();
    (h.io as { metric?: unknown }).metric = () => { throw new Error('analytics down'); };
    await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true });
    const b = h.connect(); await b.say({ t: 'hello', name: 'Amaka' });
    await b.say({ t: 'ready', ready: true });
    await a.say({ t: 'start' });
    expect(a.got.some((m) => m.t === 'state')).toBe(true);
  });

  it('a room with no hook counts nothing and works as before', async () => {
    const h = counted();
    delete (h.io as { metric?: unknown }).metric;
    await h.core.setCode('ABC234');
    const a = h.connect(); await a.say({ t: 'hello', name: 'Tunde', create: true });
    expect(a.got.some((m) => m.t === 'welcome')).toBe(true);
  });
});

describe('the report', () => {
  it('has a query for each section, each over a bounded time window and a known dataset', async () => {
    const { reportQueries } = await import('../src');
    const qs = reportQueries(7);
    expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
    for (const q of qs) {
      expect(q.sql).toMatch(/FROM lt_(usage|server) WHERE timestamp > NOW\(\) - INTERVAL '7' DAY/);
      expect(q.sql).not.toMatch(/;|--/); // one statement, nothing smuggled in
    }
    // counts are weighted for sampling, never a bare COUNT() of rows
    for (const q of qs) expect(q.sql.replace(/COUNT\(DISTINCT index1\)/g, '')).not.toMatch(/COUNT\(/);
  });
  it('clamps the window to what Analytics Engine keeps', async () => {
    const { reportQueries } = await import('../src');
    expect(reportQueries(500)[0]!.sql).toContain("INTERVAL '90' DAY");
    expect(reportQueries(0)[0]!.sql).toContain("INTERVAL '1' DAY");
    expect(reportQueries(Number('x'))[0]!.sql).toContain("INTERVAL '7' DAY"); // not a number: the usual week
    expect(reportQueries(Infinity)[0]!.sql).toContain("INTERVAL '7' DAY");
  });
  it('reads the same columns the data points write', async () => {
    const { reportQueries, usagePoint } = await import('../src');
    const p = usagePoint({ name: 'game_finish', game: 'ludo', vs: 'bot', result: 'win', seconds: 90 }, '0123456789abcdef');
    const results = reportQueries(7).find((q) => q.id === 'results')!.sql;
    expect(p.blobs[0]).toBe('game_finish'); expect(results).toContain("blob1 = 'game_finish'");
    expect(p.blobs[1]).toBe('ludo'); expect(results).toContain('blob2 AS game');
    expect(p.blobs[3]).toBe('bot'); expect(results).toContain('blob4 AS vs');
    expect(p.blobs[4]).toBe('win'); expect(results).toContain("blob5 = 'win'");
    expect(p.doubles[1]).toBe(90); expect(results).toContain('double2');
  });
  it('turns rows into a readable report, and says so when there is nothing yet', async () => {
    const { formatReport } = await import('../src');
    const text = formatReport({
      active: [{ day: '2026-12-17', installs: 40, events: 900 }, { day: '2026-12-18', installs: 60, events: 1500 }],
      weekly: [{ installs: 100 }],
      games: [{ game: 'ludo', vs: 'bot', started: 200, finished: 150 }],
      results: [{ game: 'ludo', vs: 'bot', finished: 150, wins: 60, draws: 0, avg_seconds: 540 }],
      server_rooms: [{ day: '2026-12-18', game: 'whot', started: 10, rematches: 4, joins: 25 }],
    }, 7);
    expect(text).toContain('whole period: 100 installs; a typical day: 50; daily share of the period: 50%');
    expect(text).toMatch(/ludo\s+bot\s+200\s+150\s+75%/);
    expect(text).toMatch(/ludo\s+bot\s+150\s+40%\s+0\s+9\.0 min/);
    expect(text).toContain('rooms started: 10; rematch rate: 40%');
    expect(text).toContain('(nothing yet)'); // the sections with no rows
    expect(formatReport({}, 1)).toContain('the last 1 day');
  });
});

describe('POST /events', () => {
  const iid = '0123456789abcdef';
  const post = (body: unknown, init: RequestInit = {}) => new Request('https://rooms.example/events', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...init });
  function harness(over: Partial<{ allowed: string[]; origin: string | null; originOk: boolean }> = {}) {
    const written: Array<{ indexes: string[]; blobs: string[]; doubles: number[] }> = [];
    const counted: Array<[string, unknown]> = [];
    const o = { allowed: [] as string[], origin: null as string | null, originOk: true, ...over, write: (p: { indexes: string[]; blobs: string[]; doubles: number[] }) => { written.push(p); }, count: (n: string, f?: unknown) => { counted.push([n, f]); } };
    return { written, counted, run: (r: Request) => handleEventsFor(r, o) };
  }
  // typed shim so the test does not depend on the exact option type names
  async function handleEventsFor(r: Request, o: Parameters<typeof import('../src').handleEvents>[1]) { const { handleEvents } = await import('../src'); return handleEvents(r, o); }

  it('stores each event as its own data point and answers 204 with nothing in the body', async () => {
    const h = harness();
    const res = await h.run(post({ iid, events: [{ name: 'app_open', lang: 'pcm' }, { name: 'game_start', game: 'ludo', vs: 'bot', players: 4 }] }));
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
    expect(h.written.map((p) => p.blobs[0])).toEqual(['app_open', 'game_start']);
    expect(h.written.every((p) => p.indexes[0] === iid)).toBe(true);
    expect(h.counted).toEqual([['events_in', { n: 2 }]]);
  });

  it('never stores what the schema has no place for', async () => {
    const h = harness();
    await h.run(post({ iid, name: 'Tunde', events: [{ name: 'game_start', game: 'ludo', playerName: 'Tunde', room: 'KQ7M2X', mode: 'room KQ7M2X' }] }));
    expect(JSON.stringify(h.written)).not.toMatch(/Tunde|KQ7M2X/);
    expect(h.written[0]!.blobs.slice(0, 3)).toEqual(['game_start', 'ludo', '']);
  });

  it('refuses a body that is not a batch, is too big, or is not JSON, and says why in the health count', async () => {
    const h = harness();
    expect((await h.run(post({ iid: 'nope', events: [] }))).status).toBe(400);
    expect((await h.run(post('{not json'))).status).toBe(400);
    expect((await h.run(post(JSON.stringify({ iid, events: [{ name: 'app_open', pad: 'x'.repeat(9000) }] })))).status).toBe(400);
    expect(h.written).toEqual([]);
    expect(h.counted).toEqual([['events_rejected', { detail: 'bad_batch' }], ['events_rejected', { detail: 'bad_batch' }], ['events_rejected', { detail: 'too_big' }]]);
  });

  it('writes at most 20 data points however many events arrive', async () => {
    const h = harness();
    await h.run(post({ iid, events: Array.from({ length: 60 }, () => ({ name: 'screen', path: '/' })) }));
    expect(h.written).toHaveLength(20);
    expect(h.counted).toEqual([['events_in', { n: 20 }]]);
  });

  it('only takes POST, and answers a preflight', async () => {
    const h = harness();
    expect((await h.run(new Request('https://rooms.example/events', { method: 'GET' }))).status).toBe(405);
    const pre = await h.run(new Request('https://rooms.example/events', { method: 'OPTIONS' }));
    expect(pre.status).toBe(204);
    expect(pre.headers.get('access-control-allow-methods')).toContain('POST');
  });

  it('keeps out sites that are not allowed, and counts the refusal', async () => {
    const h = harness({ allowed: ['https://lagostycoon.example'], origin: 'https://evil.example', originOk: false });
    const res = await h.run(post({ iid, events: [{ name: 'app_open' }] }));
    expect(res.status).toBe(403);
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
    expect(h.written).toEqual([]);
    expect(h.counted).toEqual([['origin_refused', { detail: 'events' }]]);
  });

  it('lets an allowed site read the answer, and any site when no list is set', async () => {
    const a = harness({ allowed: ['https://lagostycoon.example'], origin: 'https://lagostycoon.example', originOk: true });
    expect((await a.run(post({ iid, events: [] }))).headers.get('access-control-allow-origin')).toBe('https://lagostycoon.example');
    const open = harness();
    expect((await open.run(post({ iid, events: [] }))).headers.get('access-control-allow-origin')).toBe('*');
  });

  it('still answers 204 if storing fails', async () => {
    const h = harness();
    const res = await handleEventsFor(post({ iid, events: [{ name: 'app_open' }] }), { allowed: [], origin: null, originOk: true, write: () => { throw new Error('dataset down'); }, count: () => {} });
    expect(res.status).toBe(204);
    void h;
  });
});
