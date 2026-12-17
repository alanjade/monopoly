import { DurableObject } from 'cloudflare:workers';
import { tournamentService as service } from '@lagos/engine';
import type { MatchConfig, MatchReport } from '@lagos/engine';
import type { Registry, Room } from './index';

/**
 * One Durable Object per tournament. The front Worker has already checked who is asking (`x-user`, `x-admin`).
 * `/internal/report` is only for match rooms: the front Worker never forwards that path.
 */
export class TournamentObject extends DurableObject<{ ROOM: DurableObjectNamespace<Room>; REGISTRY: DurableObjectNamespace<Registry> }> {
  async fetch(req: Request): Promise<Response> {
    const action = new URL(req.url).pathname.split('/')[3] ?? '';
    const user = req.headers.get('x-user');
    const admin = req.headers.get('x-admin') === '1';
    let e = await this.ctx.storage.get<service.Event>('event');
    if (new URL(req.url).pathname === '/internal/report') {
      const { key, report } = await req.json<{ key: string; report: MatchReport }>();
      if (!e?.pairings[key]) return Response.json({ over: true });
      if (report.type === 'arrive') e = service.arrive(e, key, report.userId);
      else if (report.type === 'begin') e = service.begin(e, key);
      else e = service.result(e, key, report.winner, Date.now(), Math.random, report.tiebreak);
      await this.save(e);
      return Response.json({ over: !e.pairings[key] });
    }
    if (req.method === 'POST') {
      const body = await req.json<{ name?: unknown; title?: unknown; game?: unknown; mode?: unknown }>().catch(() => ({}) as Record<string, unknown>);
      if (!user) return Response.json({ error: 'sign_in' }, { status: 401 });
      if ((action === 'create' || action === 'start') && !admin) return Response.json({ error: 'not_allowed' }, { status: 403 });
      if (action === 'create') {
        if (e) return Response.json({ error: 'exists' }, { status: 409 });
        e = service.newEvent(body);
        // Kept so that match rooms can report back to this object.
        await this.ctx.storage.put('name', new URL(req.url).pathname.split('/')[2]!);
      } else if (!e) return Response.json({ error: 'not_found' }, { status: 404 });
      else {
        try {
          if (action === 'join') e = service.register(e, user, body.name);
          else if (action === 'leave') e = service.withdraw(e, user);
          else if (action === 'start') e = service.start(e, Date.now(), Math.random);
          else return Response.json({ error: 'not_found' }, { status: 404 });
        } catch (err) {
          if (err instanceof service.TournamentError) return Response.json({ error: err.code }, { status: 409 });
          throw err;
        }
      }
      await this.save(e);
    }
    // `admin` only tells the page whether to offer Create and Start; the checks above are what enforce it.
    // `now` is the server's clock: the page uses it to count down to `due` correctly even when the phone's clock is wrong.
    return e ? Response.json({ ...service.publicView(e, user), admin, now: Date.now() }) : Response.json({ error: 'not_found', admin }, { status: 404 });
  }

  private async save(e: service.Event): Promise<void> {
    await this.ctx.storage.put('event', e);
    await this.openRooms(e);
    await this.list(e);
    const at = service.nextDeadline(e);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  /** Keeps this tournament's line in the public list up to date. A list that cannot be reached never stops a match. */
  private async list(e: service.Event): Promise<void> {
    const name = await this.ctx.storage.get<string>('name');
    if (!name) return;
    try { await this.env.REGISTRY.get(this.env.REGISTRY.idFromName('all')).fetch('https://registry/t/upsert', { method: 'POST', body: JSON.stringify(service.summary(e, name)) }); } catch { /* the list is only a convenience */ }
  }

  /** Tells each new match room who it is for. */
  private async openRooms(e: service.Event): Promise<void> {
    const tournament = (await this.ctx.storage.get<string>('name'))!;
    const opened = (await this.ctx.storage.get<string[]>('opened')) ?? [];
    for (const [key, p] of Object.entries(e.pairings)) {
      if (opened.includes(p.room)) continue;
      const ids = e.bracket!.rounds[Number(key.split(':')[0])]![Number(key.split(':')[1])]!.players;
      const match: MatchConfig = { tournament, key, game: e.game, mode: e.mode, players: ids.map((id) => e.players.find((x) => x.userId === id)!) };
      const res = await this.env.ROOM.get(this.env.ROOM.idFromName(p.room)).fetch(`https://room/match/${p.room}`, { method: 'POST', body: JSON.stringify(match) });
      if (res.ok) opened.push(p.room);
    }
    await this.ctx.storage.put('opened', opened);
  }

  async alarm(): Promise<void> {
    const e = await this.ctx.storage.get<service.Event>('event');
    if (e) await this.save(service.expire(e, Date.now(), Math.random));
  }
}
