import { DurableObject } from 'cloudflare:workers';
import { TournamentCore } from '@lagos/engine';
import type { MatchReport } from '@lagos/engine';
import type { Registry, Room } from './index';

/**
 * One Durable Object per tournament. The tournament itself lives in `TournamentCore` (packages/engine/src/tournament-core.ts), which
 * does not depend on Cloudflare, so a laptop host runs the same code. This class only connects it to Cloudflare: storage, the alarm,
 * the room objects and the public list. The front Worker has already checked who is asking (`x-user`, `x-admin`).
 * `/internal/report` is only for match rooms: the front Worker never forwards that path.
 */
export class TournamentObject extends DurableObject<{ ROOM: DurableObjectNamespace<Room>; REGISTRY: DurableObjectNamespace<Registry> }> {
  private core = new TournamentCore({
    storage: this.ctx.storage,
    openRoom: async (room, match) => {
      const res = await this.env.ROOM.get(this.env.ROOM.idFromName(room)).fetch(`https://room/match/${room}`, { method: 'POST', body: JSON.stringify(match) });
      return res.ok;
    },
    list: async (summary) => { await this.env.REGISTRY.get(this.env.REGISTRY.idFromName('all')).fetch('https://registry/t/upsert', { method: 'POST', body: JSON.stringify(summary) }); },
  });

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path === '/internal/report') {
      const { key, report } = await req.json<{ key: string; report: MatchReport }>();
      return Response.json(await this.core.report(key, report));
    }
    const method = req.method === 'POST' ? 'POST' : 'GET';
    const body = method === 'POST' ? await req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>) : undefined;
    const r = await this.core.handle({ method, name: path.split('/')[2] ?? '', action: path.split('/')[3] ?? '', user: req.headers.get('x-user'), admin: req.headers.get('x-admin') === '1', body });
    return Response.json(r.body, { status: r.status });
  }

  alarm(): Promise<void> { return this.core.alarm(); }
}
