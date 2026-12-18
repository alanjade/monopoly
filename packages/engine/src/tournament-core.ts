/**
 * One tournament, with no Cloudflare in it: the Durable Object on the Worker and the plain Node host (a laptop on Wi-Fi) both
 * wrap this. It keeps the event in storage, opens a room for each match, keeps the public list up to date, and forfeits
 * players who do not come. Who is asking (`user`, `admin`) is decided by the caller, never by the page.
 */
import type { MatchConfig, MatchReport, RoomStorage } from './room';
import * as service from './tournament-service';

export interface TournamentIO {
  storage: RoomStorage;
  /** Tells a match room who it is for. True when the room took it (it is then not asked again). */
  openRoom(room: string, match: MatchConfig): Promise<boolean>;
  /** Keeps this tournament's line in the public list up to date. A list that cannot be reached never stops a match. */
  list?(summary: service.Summary): Promise<void>;
  /** True when this room came back from a saved file with its game, so a match already under way keeps its place. */
  hasRoom?(room: string): boolean;
  now?(): number;
  rand?(): number;
}

export interface TournamentRequest {
  method: 'GET' | 'POST';
  /** The tournament's name, as in the address. Kept on create so that match rooms can report back. */
  name: string;
  /** `create`, `join`, `leave`, `start`, or empty for a plain read. */
  action: string;
  user: string | null;
  admin: boolean;
  body?: unknown;
}
export interface TournamentReply { status: number; body: Record<string, unknown> }

export class TournamentCore {
  constructor(private io: TournamentIO) {}
  private now = () => (this.io.now ?? Date.now)();
  private rand = () => (this.io.rand ?? Math.random)();
  private event = () => this.io.storage.get<service.Event>('event');

  async handle(req: TournamentRequest): Promise<TournamentReply> {
    let e = await this.event();
    if (req.method === 'POST') {
      const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
      if (!req.user) return { status: 401, body: { error: 'sign_in' } };
      if ((req.action === 'create' || req.action === 'start') && !req.admin) return { status: 403, body: { error: 'not_allowed' } };
      if (req.action === 'create') {
        if (e) return { status: 409, body: { error: 'exists' } };
        e = service.newEvent(body);
        await this.io.storage.put('name', req.name);
      } else if (!e) return { status: 404, body: { error: 'not_found' } };
      else {
        try {
          if (req.action === 'join') e = service.register(e, req.user, body.name);
          else if (req.action === 'leave') e = service.withdraw(e, req.user);
          else if (req.action === 'start') e = service.start(e, this.now(), () => this.rand());
          else return { status: 404, body: { error: 'not_found' } };
        } catch (err) {
          if (err instanceof service.TournamentError) return { status: 409, body: { error: err.code } };
          throw err;
        }
      }
      await this.save(e);
    }
    // `admin` only tells the page whether to offer Create and Start; the checks above are what enforce it.
    // `now` is the server's clock: the page uses it to count down to `due` correctly even when the phone's clock is wrong.
    if (!e) return { status: 404, body: { error: 'not_found', admin: req.admin } };
    return { status: 200, body: { ...service.publicView(e, req.user), admin: req.admin, now: this.now() } };
  }

  /** A match room tells the tournament what happened. `over` means the room is no longer needed. */
  async report(key: string, report: MatchReport): Promise<{ over: boolean }> {
    let e = await this.event();
    if (!e?.pairings[key]) return { over: true };
    if (report.type === 'arrive') e = service.arrive(e, key, report.userId);
    else if (report.type === 'begin') e = service.begin(e, key);
    else if (report.type === 'ranking') e = service.tableResult(e, key, report.order, this.now(), () => this.rand());
    else e = service.result(e, key, report.winner, this.now(), () => this.rand(), report.tiebreak);
    await this.save(e);
    return { over: !e.pairings[key] };
  }

  /** The earliest no-show deadline has passed: whoever did not come loses. */
  async alarm(): Promise<void> {
    const e = await this.event();
    if (e) await this.save(service.expire(e, this.now(), () => this.rand()));
  }

  /**
   * After the host restarts: its match rooms are gone, so each match still open gets a new room (same code, a fresh game) and
   * a fresh no-show clock, and the public list is filled in again. A finished tournament is only listed.
   */
  async restore(): Promise<void> {
    const e = await this.event();
    if (!e) return;
    if (!service.started(e) || (e.bracket?.champion ?? e.elim?.champion) != null) { await this.listIt(e); return; }
    const now = this.now();
    // A match whose room came back with its game keeps going: nobody forfeits for not showing up in a game already begun.
    const pairings = Object.fromEntries(Object.entries(e.pairings).map(([k, p]) => [k, p.deadline === null && this.io.hasRoom?.(p.room) ? p : { ...p, arrived: [], deadline: now + service.NO_SHOW_MS }]));
    await this.io.storage.delete('opened');
    await this.save({ ...e, pairings });
  }

  private async save(e: service.Event): Promise<void> {
    await this.io.storage.put('event', e);
    await this.openRooms(e);
    await this.listIt(e);
    const at = service.nextDeadline(e);
    if (at === null) await this.io.storage.deleteAlarm();
    else await this.io.storage.setAlarm(at);
  }

  private async listIt(e: service.Event): Promise<void> {
    const name = await this.io.storage.get<string>('name');
    if (!name || !this.io.list) return;
    try { await this.io.list(service.summary(e, name)); } catch { /* the list is only a convenience */ }
  }

  private async openRooms(e: service.Event): Promise<void> {
    const tournament = await this.io.storage.get<string>('name');
    if (!tournament || !service.started(e)) return;
    const opened = (await this.io.storage.get<string[]>('opened')) ?? [];
    for (const [key, p] of Object.entries(e.pairings)) {
      if (opened.includes(p.room)) continue;
      const [round, index] = key.split(':').map(Number) as [number, number];
      const ids = (e.elim ? e.elim.rounds[round]![index]!.players : e.bracket!.rounds[round]![index]!.players) as string[];
      const match: MatchConfig = { tournament, key, game: e.game, mode: e.mode, ...(e.elim ? { format: 'table' as const } : {}), players: ids.map((id) => e.players.find((x) => x.userId === id)!) };
      if (await this.io.openRoom(p.room, match)) opened.push(p.room);
    }
    await this.io.storage.put('opened', opened);
  }
}
