import { DurableObject } from 'cloudflare:workers';
import { tournamentService as service } from '@lagos/engine';

/**
 * One Durable Object per tournament. The front Worker has already checked who is asking (`x-user`, `x-admin`).
 * Match results are not accepted here: match rooms will call them directly.
 */
export class TournamentObject extends DurableObject {
  async fetch(req: Request): Promise<Response> {
    const action = new URL(req.url).pathname.split('/')[3] ?? '';
    const user = req.headers.get('x-user');
    const admin = req.headers.get('x-admin') === '1';
    let e = await this.ctx.storage.get<service.Event>('event');
    if (req.method === 'POST') {
      const body = await req.json<{ name?: unknown; title?: unknown; game?: unknown; mode?: unknown }>().catch(() => ({}) as Record<string, unknown>);
      if (!user) return Response.json({ error: 'sign_in' }, { status: 401 });
      if ((action === 'create' || action === 'start') && !admin) return Response.json({ error: 'not_allowed' }, { status: 403 });
      if (action === 'create') {
        if (e) return Response.json({ error: 'exists' }, { status: 409 });
        e = service.newEvent(body);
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
    return e ? Response.json(service.publicView(e, user)) : Response.json({ error: 'not_found' }, { status: 404 });
  }

  private async save(e: service.Event): Promise<void> {
    await this.ctx.storage.put('event', e);
    const at = service.nextDeadline(e);
    if (at === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(at);
  }

  async alarm(): Promise<void> {
    const e = await this.ctx.storage.get<service.Event>('event');
    if (e) await this.save(service.expire(e, Date.now(), Math.random));
  }
}
