import { DurableObject } from 'cloudflare:workers';
import { PUBLIC_ROOM_TTL_MS, ROOM_CODE, RoomCore, fetchAdmobKeys, gateConfigFrom, handleAdmobSsv, handleEvents, healthPoint, openRooms, supabaseAccounts, supabaseGate, tournamentService } from '@lagos/engine';
import type { HealthEventName, HealthFields } from '@lagos/engine';
import type { RegistryEntry, RoomSocket } from '@lagos/engine';
import type { TournamentObject } from './tournament';
export { TournamentObject } from './tournament';

interface Env { TOURNAMENT: DurableObjectNamespace<TournamentObject>; /** Comma separated account ids allowed to create and start tournaments. */ TOURNAMENT_ADMINS?: string; /** Comma separated site origins allowed to open rooms from a browser, e.g. https://lagos-tycoon.vercel.app. Empty: any (local play, tests). */ ALLOWED_ORIGINS?: string; ROOM: DurableObjectNamespace<Room>; REGISTRY: DurableObjectNamespace<Registry>; /** Test override for how long an empty room is kept (ms). */ IDLE_MS?: string; /** Test override for the pause between bot moves (ms). */ BOT_STEP_MS?: string;
  /** Daily limit on finished online games (see docs/limits.md). The limit is on only when all three SUPABASE_ values are set. */ SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; /** A secret: `wrangler secret put SUPABASE_SERVICE_KEY`. */ SUPABASE_SERVICE_KEY?: string; FREE_ONLINE_GAMES?: string;
  /** "1": online play needs a signed-in account. Only applies when the SUPABASE_ values are set. */ REQUIRE_SIGN_IN?: string;
  /** "web": a signed-in player on the website gets a bonus game after a web rewarded ad, up to ADMOB_MAX_PER_DAY (shared with the app). "test": free bonus games. Anything else: none from /bonus. */ AD_REWARD?: string;
  /** Rewarded ads (AdMob SSV, see docs/ads.md): the most bonus games one player can earn in a day (default 3), and a comma separated list of the ad unit ids that count (empty: any). */ ADMOB_MAX_PER_DAY?: string; ADMOB_AD_UNITS?: string;
  /** Anonymous usage events from the web app (docs/analytics.md). Left unbound, /events accepts and discards them. */ USAGE?: AnalyticsEngineDataset;
  /** The server's own health numbers: rooms started, errors sent, requests refused. Left unbound, nothing is counted. */ SERVER?: AnalyticsEngineDataset }

/** Count something about the server itself. Best effort: a failure here never reaches a player. */
const count = (env: Env, name: HealthEventName, fields?: HealthFields): void => { try { env.SERVER?.writeDataPoint(healthPoint(name, fields)); } catch { /* not counted */ } };

/** Front Worker: routing only. Keep CPU use tiny (free plan allows 10 ms per request). */
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    // Browsers send an Origin header on cross-site requests and on WebSockets. If ALLOWED_ORIGINS is set, other sites are refused,
    // so a stranger's web page cannot use this server for its own games. Tools with no Origin header still work.
    const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
    const origin = req.headers.get('Origin');
    const originOk = allowed.length === 0 || origin === null || allowed.includes(origin);
    if (path === '/events') return handleEvents(req, { allowed, origin, originOk, write: (p) => env.USAGE?.writeDataPoint(p), count: (name, fields) => count(env, name, fields) });
    // The daily limit's two small endpoints, called by the web app with the player's sign-in token.
    if ((path === '/limit' || path === '/bonus') && originOk) {
      const cors: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
      if (allowed.length === 0) cors['access-control-allow-origin'] = '*'; else if (origin !== null) cors['access-control-allow-origin'] = origin;
      if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      return accountsReply(req, env, path, cors);
    }
    // Google's server calls this when a player finishes a rewarded ad. No browser is involved, so no origin or sign-in check:
    // the signature is the proof, and nothing is granted without it.
    if (path === '/admob-ssv' && req.method === 'GET') {
      const cfg = gateConfigFrom(env);
      if (!cfg) return new Response('off', { status: 503 });
      const accounts = supabaseAccounts(cfg);
      const max = Number(env.ADMOB_MAX_PER_DAY ?? 3);
      const { status } = await handleAdmobSsv(req.url, {
        keys: (force) => fetchAdmobKeys(fetch, force),
        grant: (user, tx) => accounts.grantAdBonus(user, tx, Number.isFinite(max) ? max : 3),
        units: (env.ADMOB_AD_UNITS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      });
      return new Response(status === 200 ? 'ok' : 'no', { status });
    }
    if (/^\/tournament\/[a-z0-9-]{3,32}(\/(create|join|leave|start))?$/.test(path) && originOk) return tournamentReply(req, env, path, allowed, origin);
    if (path === '/tournaments' && req.method === 'GET') {
      const res = await env.REGISTRY.get(env.REGISTRY.idFromName('all')).fetch('https://registry/t/list');
      const headers: Record<string, string> = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
      if (allowed.length === 0) headers['access-control-allow-origin'] = '*';
      else if (origin !== null && originOk) headers['access-control-allow-origin'] = origin;
      return new Response(res.body, { headers });
    }
    if (path === '/rooms' && req.method === 'GET') {
      // The public room list: open lobbies whose host chose to show them.
      const res = await env.REGISTRY.get(env.REGISTRY.idFromName('all')).fetch('https://registry/list');
      const headers: Record<string, string> = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
      if (allowed.length === 0) headers['access-control-allow-origin'] = '*';
      else if (origin !== null && originOk) headers['access-control-allow-origin'] = origin;
      return new Response(res.body, { headers });
    }
    const m = path.match(ROOM_CODE);
    if (!m) return new Response('Not found', { status: 404 });
    if (!originOk) { count(env, 'origin_refused', { detail: 'room' }); return new Response('Origin not allowed', { status: 403 }); }
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected WebSocket', { status: 426 });
    return env.ROOM.get(env.ROOM.idFromName(m[1]!)).fetch(req);
  },
};

/** Checks the sign-in token, then hands the request to that tournament's object. Ids from the browser are never trusted. */
async function tournamentReply(req: Request, env: Env, path: string, allowed: string[], origin: string | null): Promise<Response> {
  const cors: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
  if (allowed.length === 0) cors['access-control-allow-origin'] = '*'; else if (origin !== null) cors['access-control-allow-origin'] = origin;
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const cfg = gateConfigFrom(env);
  if (!cfg) return Response.json({ error: 'accounts_off' }, { status: 503, headers: cors });
  try {
    const user = await supabaseAccounts(cfg).identify((req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, ''));
    const headers = new Headers();
    if (user) headers.set('x-user', user);
    if (user && (env.TOURNAMENT_ADMINS ?? '').split(',').map((s) => s.trim()).includes(user)) headers.set('x-admin', '1');
    const id = env.TOURNAMENT.idFromName(path.split('/')[2]!);
    const res = await env.TOURNAMENT.get(id).fetch(`https://tournament${path}`, { method: req.method, headers, body: req.method === 'POST' ? await req.text() : undefined });
    return new Response(res.body, { status: res.status, headers: { ...cors, 'content-type': 'application/json' } });
  } catch { return Response.json({ error: 'unavailable' }, { status: 503, headers: cors }); }
}

/** /limit (today's numbers) and /bonus (one more game, for a watched ad). Without the Supabase settings the limit is simply off. */
async function accountsReply(req: Request, env: Env, path: string, headers: Record<string, string>): Promise<Response> {
  const json = (body: object, status = 200) => Response.json(body, { status, headers });
  const cfg = gateConfigFrom(env);
  if (!cfg) return json({ enabled: false });
  const accounts = supabaseAccounts(cfg);
  const bearer = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  try {
    const user = await accounts.identify(bearer);
    if (path === '/limit' && req.method === 'GET') {
      if (!user) return json({ enabled: true, signedIn: false, free: cfg.freeGames });
      return json({ enabled: cfg.freeGames > 0, signedIn: true, ...(await accounts.limitFor(user)) });
    }
    if (path === '/bonus' && req.method === 'POST') {
      if (!user) return json({ error: 'sign_in' }, 401);
      if (env.AD_REWARD === 'web') {
        // Web ads come with no proof from Google, so the browser is believed, within the daily cap.
        const max = Number(env.ADMOB_MAX_PER_DAY ?? 3);
        if (!(await accounts.grantAdBonus(user, `web:${crypto.randomUUID()}`, Number.isFinite(max) ? max : 3))) return json({ error: 'daily_cap' }, 429);
      } else if (env.AD_REWARD === 'test') await accounts.grantBonus(user);
      else return json({ error: 'ads_unavailable' }, 501);
      return json({ ok: true, ...(await accounts.limitFor(user)) });
    }
    return json({ error: 'method' }, 405);
  } catch { return json({ error: 'unavailable' }, 503); }
}

/**
 * The public room list. One Durable Object holds a listing per open public lobby; rooms update it as people come and go.
 * Listings carry no tokens or player ids, just the code, the host's name and the head count.
 */
export class Registry extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/list') {
      const all = [...(await this.ctx.storage.list<RegistryEntry>({ prefix: 'r:' })).entries()];
      const rooms = openRooms(all.map(([, v]) => v), Date.now());
      const live = new Set(rooms.map((r) => `r:${r.code}`));
      const stale = all.filter(([k, v]) => !live.has(k) && v.at + PUBLIC_ROOM_TTL_MS <= Date.now()).map(([k]) => k);
      if (stale.length) await this.ctx.storage.delete(stale);
      return Response.json({ rooms });
    }
    // The public list of tournaments lives beside the room list, under its own key prefix.
    if (url.pathname === '/t/list') {
      const all = [...(await this.ctx.storage.list<tournamentService.ListEntry>({ prefix: 't:' })).entries()];
      const tournaments = tournamentService.listed(all.map(([, v]) => v), Date.now());
      const live = new Set(tournaments.map((x) => `t:${x.name}`));
      const stale = all.filter(([k, v]) => !live.has(k) && Date.now() - v.at >= tournamentService.IDLE_LISTED_MS).map(([k]) => k);
      if (stale.length) await this.ctx.storage.delete(stale);
      return Response.json({ tournaments });
    }
    if (url.pathname === '/t/upsert') {
      const entry = await req.json<tournamentService.Summary>();
      if (typeof entry.name !== 'string' || !/^[a-z0-9-]{3,32}$/.test(entry.name)) return new Response('bad name', { status: 400 });
      await this.ctx.storage.put(`t:${entry.name}`, { ...entry, at: Date.now() });
      return new Response('ok');
    }
    const body = await req.json<{ code?: string } & Partial<RegistryEntry>>();
    if (typeof body.code !== 'string' || !/^[A-Z0-9]{6}$/.test(body.code)) return new Response('bad code', { status: 400 });
    if (url.pathname === '/upsert') await this.ctx.storage.put(`r:${body.code}`, { ...body, at: Date.now() });
    else if (url.pathname === '/remove') await this.ctx.storage.delete(`r:${body.code}`);
    return new Response('ok');
  }
}

/**
 * One Durable Object per room. The game itself lives in `RoomCore` (packages/engine/src/room.ts), which does not depend on Cloudflare,
 * so the same code can run on a laptop or a phone. This class only connects it to Cloudflare: storage, alarms and hibernating WebSockets.
 */
export class Room extends DurableObject<Env> {
  private core: RoomCore;
  /** One stable wrapper per socket, because the core compares sockets by identity. */
  private wrapped = new WeakMap<WebSocket, RoomSocket>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.core = new RoomCore({
      storage: ctx.storage,
      sockets: () => ctx.getWebSockets().map((ws) => this.wrap(ws)),
      registry: {
        upsert: (entry) => this.registry('/upsert', entry),
        remove: (code) => this.registry('/remove', { code }),
      },
      idleMs: Number(env.IDLE_MS) || undefined,
      botStepMs: Number(env.BOT_STEP_MS) || undefined,
      report: async (match, report) => {
        const stub = env.TOURNAMENT.get(env.TOURNAMENT.idFromName(match.tournament));
        const res = await stub.fetch('https://tournament/internal/report', { method: 'POST', body: JSON.stringify({ key: match.key, report }) });
        if (!res.ok) throw new Error('tournament unavailable');
        return res.json<{ over: boolean }>();
      },
      gate: (() => { const c = gateConfigFrom(env); return c ? supabaseGate(c) : undefined; })(),
      metric: (name, fields) => count(env, name, fields),
    });
    // Memory is lost when the room hibernates, so the code is kept in storage and restored on waking.
    ctx.blockConcurrencyWhile(() => this.core.load());
  }

  private registry = (path: string, body: object) => this.env.REGISTRY.get(this.env.REGISTRY.idFromName('all')).fetch(`https://registry${path}`, { method: 'POST', body: JSON.stringify(body) });

  private wrap(ws: WebSocket): RoomSocket {
    let w = this.wrapped.get(ws);
    if (!w) {
      w = {
        send: (data) => ws.send(data),
        close: (code) => ws.close(code),
        attach: (note) => ws.serializeAttachment(note),
        attachment: () => ws.deserializeAttachment() as { id?: number; saver?: boolean } | null,
      };
      this.wrapped.set(ws, w);
    }
    return w;
  }

  async fetch(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname;
    // Only the tournament object reaches this: the front Worker forwards nothing but /room/CODE upgrades.
    if (path.startsWith('/match/') && req.method === 'POST') {
      await this.core.setCode(path.slice(7));
      await this.core.setMatch(await req.json());
      return new Response('ok');
    }
    const m = path.match(ROOM_CODE);
    if (m) await this.core.setCode(m[1]!);
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  alarm(): Promise<void> { return this.core.alarm(); }
  webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> { return this.core.message(this.wrap(ws), raw); }
  webSocketClose(ws: WebSocket, code: number): Promise<void> { return this.core.closed(this.wrap(ws), code); }
  webSocketError(ws: WebSocket): Promise<void> { return this.core.errored(this.wrap(ws)); }
}
