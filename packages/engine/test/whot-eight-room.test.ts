import { describe, expect, it } from 'vitest';
import { RoomCore } from '../src/room';
import type { RoomSocket } from '../src/room';
import type { ServerMsg } from '../src/protocol';

describe('an online Whot! room with eight players', () => {
  it('starts, deals four cards each and plays', async () => {
    const data = new Map<string, unknown>(); const sockets = new Set<RoomSocket>();
    const core = new RoomCore({
      storage: { get: async <T>(k: string) => data.get(k) as T | undefined, put: async (a: string | Record<string, unknown>, b?: unknown) => { for (const [k, v] of typeof a === 'string' ? [[a, b] as const] : Object.entries(a)) data.set(k, structuredClone(v)); }, delete: async (k: string) => { data.delete(k); }, deleteAll: async () => { data.clear(); }, setAlarm: async () => {}, deleteAlarm: async () => {} },
      sockets: () => [...sockets], registry: { upsert: async () => {}, remove: async () => {} },
    });
    await core.setCode('EIGHT8');
    const ps = [];
    for (let i = 0; i < 8; i++) {
      const got: ServerMsg[] = []; let note: { id?: number } | null = null;
      const s: RoomSocket = { send: (d) => got.push(JSON.parse(d)), close: () => {}, attach: (n) => { note = n; }, attachment: () => note };
      sockets.add(s);
      const say = (m: object) => core.message(s, JSON.stringify(m));
      await say(i === 0 ? { t: 'hello', name: 'P0', create: true, game: 'whot' } : { t: 'hello', name: `P${i}` });
      if (i > 0) await say({ t: 'ready', ready: true });
      ps.push({ got, say });
    }
    await ps[0]!.say({ t: 'start' });
    const v = (ps[3]!.got.filter((m) => m.t === 'wstate').at(-1) as { v: { hand: unknown[]; counts: number[] } }).v;
    expect(v.counts).toEqual(Array(8).fill(4));
    expect(v.hand).toHaveLength(4);
  });
});
