import { describe, expect, it } from 'vitest';
import { RoomCore } from '../src/room';
import type { MatchReport, RoomSocket } from '../src/room';
import type { ServerMsg } from '../src/protocol';

function setup(game: 'draughts' | 'whot') {
  const data = new Map<string, unknown>();
  const sockets = new Set<RoomSocket>();
  const reports: MatchReport[] = [];
  const core = new RoomCore({
    storage: {
      get: async <T>(k: string) => data.get(k) as T | undefined,
      put: async (a: string | Record<string, unknown>, b?: unknown) => { for (const [k, v] of typeof a === 'string' ? [[a, b] as const] : Object.entries(a)) data.set(k, structuredClone(v)); },
      delete: async (k: string) => { data.delete(k); },
      deleteAll: async () => { data.clear(); },
      setAlarm: async () => {}, deleteAlarm: async () => {},
    },
    sockets: () => [...sockets],
    registry: { upsert: async () => {}, remove: async () => {} },
    gate: { requireSignIn: false, identify: async (a) => a ?? null, check: async () => ({ ok: true as const }), finish: async () => { throw new Error('must not count'); } },
    report: async (_m, r) => { reports.push(r); return { over: reports.filter((x) => x.type === 'result').length === (game === 'whot' ? 2 : 1) }; },
  });
  const connect = async (auth: string) => {
    const got: ServerMsg[] = []; let note: { id?: number } | null = null;
    const s: RoomSocket = { send: (d) => got.push(JSON.parse(d)), close: () => {}, attach: (n) => { note = n; }, attachment: () => note };
    sockets.add(s);
    const say = (m: object) => core.message(s, JSON.stringify(m));
    await say({ t: 'hello', auth });
    return { got, say };
  };
  const config = { tournament: 't', key: '0:0', game, mode: 'classic' as const, players: [{ userId: 'a', name: 'Ada' }, { userId: 'b', name: 'Bayo' }] };
  return { core, data, reports, connect, config };
}

describe('tournament match room', () => {
  it('admits only the pair, starts by itself and reports the winner', async () => {
    const r = setup('draughts');
    await r.core.setMatch(r.config);
    const stranger = await r.connect('z');
    expect(stranger.got.at(-1)).toMatchObject({ t: 'error' });
    const a = await r.connect('a');
    expect(r.data.has('dstate')).toBe(false);
    await r.connect('b');
    expect(r.data.has('dstate')).toBe(true);
    await a.say({ t: 'resign' });
    expect(r.reports.map((x) => x.type)).toEqual(['arrive', 'arrive', 'begin', 'result']);
    expect(r.reports.at(-1)).toMatchObject({ winner: 'b' });
  });

  it('plays the next Whot! game after a pause', async () => {
    const r = setup('whot');
    await r.core.setMatch(r.config);
    const a = await r.connect('a');
    await r.connect('b');
    await a.say({ t: 'resign' });
    r.data.set('matchAt', 0);
    await r.core.alarm();
    expect(r.data.get('games')).toBe(2);
    expect((r.data.get('wstate') as { winner: number | null }).winner).toBeNull();
    await a.say({ t: 'resign' });
    expect(r.reports.filter((x) => x.type === 'result')).toHaveLength(2);
  });

  it('seats a table of three, starts when all are in and reports the ranking once', async () => {
    const r = setup('whot');
    await r.core.setMatch({ ...r.config, format: 'table', players: [...r.config.players, { userId: 'c', name: 'Chi' }] });
    const a = await r.connect('a'); const b = await r.connect('b');
    expect(r.data.has('wstate')).toBe(false); // two of three: not yet
    const c = await r.connect('c');
    expect((r.data.get('wstate') as { players: number }).players).toBe(3);
    await a.say({ t: 'resign' }); await b.say({ t: 'resign' });
    void c;
    const ranking = r.reports.filter((x) => x.type === 'ranking');
    expect(ranking).toHaveLength(1);
    const order = (ranking[0] as { order: string[] }).order;
    expect(order[0]).toBe('c');
    expect([...order].sort()).toEqual(['a', 'b', 'c']);
    expect(r.reports.filter((x) => x.type === 'result')).toHaveLength(0);
  });
});
