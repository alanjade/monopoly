/**
 * Runs rooms on plain Node, with no Cloudflare: the same `RoomCore` the Durable Object uses, kept in memory.
 * Rooms live only as long as this process does. Used to host a game on a laptop, and the model for hosting from a phone.
 *
 *   PORT (default 8787)  HOST (default 0.0.0.0)  ALLOWED_ORIGINS, IDLE_MS, BOT_STEP_MS as on the Worker.
 *   STATIC_DIR: serve the exported web app (apps/web/out) too, so one port carries the app and the rooms.
 *   DATA_DIR: keep tournaments in this folder, so they survive a restart of the host. Empty: kept in memory only.
 *   TOURNAMENT_ADMINS: comma separated tickets that may create and start tournaments. Empty: whoever uses this computer.
 */
import { webcrypto } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';
import { mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { PUBLIC_ROOM_TTL_MS, ROOM_CODE, RoomCore, TournamentCore, lanGate, openRooms, tournamentService } from '@lagos/engine';
import type { RegistryEntry, RoomSocket, RoomStorage } from '@lagos/engine';

// The Android app runs this on Node 18, which has no global `crypto` in scripts; the room needs it for seeds and seat ids.
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: webcrypto });

/** Storage in memory, with one alarm backed by a timer. Given a `file`, every change is also written there and read back on creation. */
export class MemoryStorage implements RoomStorage {
  private data = new Map<string, unknown>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private alarmAt: number | null = null;
  constructor(private onAlarm: () => void, private file?: string) {
    if (!file) return;
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as { data?: Record<string, unknown>; alarmAt?: number | null };
      for (const [k, v] of Object.entries(saved.data ?? {})) this.data.set(k, v);
      if (typeof saved.alarmAt === 'number') this.arm(saved.alarmAt);
    } catch { /* no file yet, or one that cannot be read: start empty */ }
  }
  get size(): number { return this.data.size; }
  private arm(at: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.alarmAt = at;
    this.timer = setTimeout(() => { this.timer = null; this.alarmAt = null; this.onAlarm(); }, Math.min(Math.max(0, at - Date.now()), 2 ** 31 - 1));
  }
  /** Written to a temporary file and renamed, so a crash half way never leaves a broken file. */
  private save(): void {
    if (!this.file) return;
    try {
      const tmp = `${this.file}.tmp`;
      writeFileSync(tmp, JSON.stringify({ data: Object.fromEntries(this.data), alarmAt: this.alarmAt }));
      renameSync(tmp, this.file);
    } catch (e) { console.error('could not save', this.file, e); }
  }
  async get<T = unknown>(key: string): Promise<T | undefined> { return this.data.get(key) as T | undefined; }
  async put(a: string | Record<string, unknown>, b?: unknown): Promise<void> {
    if (typeof a === 'string') this.data.set(a, structuredClone(b));
    else for (const [k, v] of Object.entries(a)) this.data.set(k, structuredClone(v));
    this.save();
  }
  async delete(key: string): Promise<void> { this.data.delete(key); this.save(); }
  async deleteAll(): Promise<void> { this.data.clear(); this.save(); }
  async setAlarm(at: number): Promise<void> { this.arm(at); this.save(); }
  async deleteAlarm(): Promise<void> { this.stop(); this.alarmAt = null; this.save(); }
  /** Stops the timer without touching what is saved (the host is closing, and the tournament goes on after the next start). */
  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }
}

/** Addresses that mean "this computer": the loopback ones and each of its own network addresses. */
export function ownAddresses(): Set<string> {
  const out = new Set(['127.0.0.1', '::1']);
  // Some Android versions refuse this call. Without it only loopback counts as "this computer"; the server must still start.
  try { for (const list of Object.values(networkInterfaces())) for (const a of list ?? []) out.add(a.address); } catch (e) { console.error('could not list network addresses', e); }
  return out;
}
const plainAddress = (a: string | undefined): string => (a ?? '').replace(/^::ffff:/, '');

export interface HostOptions { /** Tickets (`lan:…`) allowed to create and start tournaments. Empty: whoever uses the computer that runs the host. */ tournamentAdmins?: string; port?: number; host?: string; allowedOrigins?: string; idleMs?: number; botStepMs?: number; /** A folder of exported web app files (`apps/web/out`) to serve from the same port. */ staticDir?: string; /** A folder to keep tournaments in, so they survive a restart. Empty: kept in memory only. */ dataDir?: string }

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json',
};

/** The file for a web address under `dir`: `/room` is `room.html`, `/` is `index.html`. Never anything outside `dir`. */
export async function findStatic(dir: string, urlPath: string): Promise<string | null> {
  let rel: string;
  try { rel = normalize(decodeURIComponent(urlPath)); } catch { return null; }
  const root = resolve(dir);
  const base = resolve(join(root, rel));
  if (base !== root && !base.startsWith(root + sep)) return null;
  for (const candidate of [base, `${base}.html`, join(base, 'index.html')]) {
    try { if ((await stat(candidate)).isFile()) return candidate; } catch { /* try the next */ }
  }
  return null;
}

export function startHost(opts: HostOptions = {}) {
  const allowed = (opts.allowedOrigins ?? '').split(',').map((o) => o.trim().replace(/\/$/, '')).filter(Boolean);
  const registry = new Map<string, RegistryEntry>();
  const rooms = new Map<string, { core: RoomCore; storage: MemoryStorage; sockets: Set<RoomSocket>; saved: boolean }>();
  const tournaments = new Map<string, { core: TournamentCore; storage: MemoryStorage }>();
  const tournamentList = new Map<string, tournamentService.ListEntry>();
  const gate = lanGate();
  const admins = (opts.tournamentAdmins ?? '').split(',').map((a) => a.trim()).filter(Boolean);
  const mine = ownAddresses();

  const roomFile = (code: string) => (opts.dataDir ? join(opts.dataDir, `room-${code}.json`) : undefined);
  /** A tournament match room is saved to `dataDir` too (`save`), so a game under way carries on after a restart. */
  function room(code: string, save = false) {
    let r = rooms.get(code);
    if (r) return r;
    const sockets = new Set<RoomSocket>();
    const storage: MemoryStorage = new MemoryStorage(() => {
      // A failed alarm must not take the host down.
      core.alarm().then(() => { if (sockets.size === 0 && storage.size === 0) rooms.delete(code); }).catch((e) => console.error('alarm failed', e));
    }, save ? roomFile(code) : undefined);
    const core = new RoomCore({
      storage,
      sockets: () => [...sockets],
      registry: {
        upsert: async (e) => { registry.set(e.code, { ...e, at: Date.now() }); },
        remove: async (c) => { registry.delete(c); },
      },
      idleMs: opts.idleMs,
      botStepMs: opts.botStepMs,
      // Phones identify themselves with a ticket, which is how a tournament match knows its two players.
      gate,
      report: async (match, report) => {
        const t = tournaments.get(match.tournament);
        if (!t) throw new Error('tournament unavailable');
        return t.core.report(match.key, report);
      },
    });
    r = { core, storage, sockets, saved: save && !!opts.dataDir };
    rooms.set(code, r);
    return r;
  }

  function tournament(name: string) {
    let t = tournaments.get(name);
    if (t) return t;
    const storage: MemoryStorage = new MemoryStorage(() => { core.alarm().catch((e) => console.error('tournament alarm failed', e)); }, opts.dataDir ? join(opts.dataDir, `tournament-${name}.json`) : undefined);
    const core = new TournamentCore({
      storage,
      openRoom: async (code, match) => { const r = room(code, true); await r.core.setCode(code); await r.core.setMatch(match); return true; },
      hasRoom: (code) => rooms.get(code)?.saved === true && rooms.get(code)!.storage.size > 0,
      list: async (summary) => { tournamentList.set(summary.name, { ...summary, at: Date.now() }); },
    });
    t = { core, storage };
    tournaments.set(name, t);
    return t;
  }

  // Saved match rooms and tournaments come back before anyone connects. Rooms first: a tournament asks which of its rooms exist.
  const boot = (async () => {
    if (!opts.dataDir) return;
    mkdirSync(opts.dataDir, { recursive: true });
    for (const f of readdirSync(opts.dataDir)) {
      const m = f.match(/^room-([A-Z0-9]{6})\.json$/);
      if (!m) continue;
      const file = join(opts.dataDir, f);
      if (Date.now() - statSync(file).mtimeMs >= 24 * 60 * 60 * 1000) { try { unlinkSync(file); } catch { /* leave it */ } continue; }
      const r = room(m[1]!, true);
      if (r.storage.size === 0) { try { unlinkSync(file); } catch { /* leave it */ } rooms.delete(m[1]!); continue; }
      await r.core.setCode(m[1]!);
      await r.core.resumeAfterRestart();
    }
    for (const f of readdirSync(opts.dataDir)) {
      const m = f.match(/^tournament-([a-z0-9-]{3,32})\.json$/);
      if (!m) continue;
      const file = join(opts.dataDir, f);
      const age = Date.now() - statSync(file).mtimeMs;
      if (age >= tournamentService.IDLE_LISTED_MS) { try { unlinkSync(file); } catch { /* leave it */ } continue; } // nobody touched it for a week
      const t = tournament(m[1]!);
      t.core.restore().then(() => {
        // Listed as it was, not as new: a finished tournament leaves the list a day after it finished.
        const e = tournamentList.get(m[1]!);
        if (e) tournamentList.set(m[1]!, { ...e, at: Date.now() - age });
      }).catch((err) => console.error('could not restore tournament', m[1], err));
    }
  })();

  const readBody = (req: IncomingMessage): Promise<unknown> => new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 4096) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });

  const originOk = (origin: string | undefined) => allowed.length === 0 || origin === undefined || allowed.includes(origin);

  const server = createServer((req, res) => {
    const origin = req.headers.origin;
    const urlPath = (req.url ?? '').split('?')[0]!;
    const cors = (): Record<string, string> => {
      const h: Record<string, string> = { 'cache-control': 'no-store', vary: 'Origin', 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'GET, POST, OPTIONS' };
      if (allowed.length === 0) h['access-control-allow-origin'] = '*'; else if (origin !== undefined && originOk(origin)) h['access-control-allow-origin'] = origin;
      return h;
    };
    if (req.method === 'GET' && urlPath === '/tournaments') {
      const entries = [...tournamentList.values()];
      const list = tournamentService.listed(entries, Date.now());
      const live = new Set(list.map((x) => x.name));
      for (const e of entries) if (!live.has(e.name) && Date.now() - e.at >= tournamentService.IDLE_LISTED_MS) tournamentList.delete(e.name);
      res.writeHead(200, { ...cors(), 'content-type': 'application/json' }).end(JSON.stringify({ tournaments: list }));
      return;
    }
    const tm = urlPath.match(/^\/tournament\/([a-z0-9-]{3,32})(?:\/(create|join|leave|start))?$/);
    if (tm && originOk(origin)) {
      if (req.method === 'OPTIONS') { res.writeHead(204, cors()).end(); return; }
      if (req.method !== 'GET' && req.method !== 'POST') { res.writeHead(405, cors()).end(); return; }
      void (async () => {
        const body = req.method === 'POST' ? await readBody(req) : undefined;
        const user = await gate.identify((req.headers.authorization ?? '').replace(/^Bearer\s+/i, ''));
        // The organiser is whoever uses the computer that runs the host, unless the host names its organisers' tickets.
        const admin = user !== null && (admins.length > 0 ? admins.includes(user) : mine.has(plainAddress(req.socket.remoteAddress)));
        const reply = await tournament(tm[1]!).core.handle({ method: req.method === 'POST' ? 'POST' : 'GET', name: tm[1]!, action: tm[2] ?? '', user, admin, body });
        res.writeHead(reply.status, { ...cors(), 'content-type': 'application/json' }).end(JSON.stringify(reply.body));
      })().catch((e) => { console.error('tournament error', e); if (!res.headersSent) res.writeHead(500, cors()); res.end(); });
      return;
    }
    if (req.method === 'GET' && urlPath === '/rooms') {
      const all = [...registry.values()];
      const list = openRooms(all, Date.now());
      const live = new Set(list.map((x) => x.code));
      for (const e of all) if (!live.has(e.code) && e.at + PUBLIC_ROOM_TTL_MS <= Date.now()) registry.delete(e.code);
      const headers: Record<string, string> = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Origin' };
      if (allowed.length === 0) headers['access-control-allow-origin'] = '*';
      else if (origin !== undefined && originOk(origin)) headers['access-control-allow-origin'] = origin;
      res.writeHead(200, headers).end(JSON.stringify({ rooms: list }));
      return;
    }
    if (opts.staticDir && (req.method === 'GET' || req.method === 'HEAD')) {
      const path = (req.url ?? '/').split('?')[0]!;
      findStatic(opts.staticDir, path).then(async (file) => {
        const found = file ?? (await findStatic(opts.staticDir!, '/404'));
        if (!found) { res.writeHead(404).end('Not found'); return; }
        const body = await readFile(found);
        res.writeHead(file ? 200 : 404, { 'content-type': TYPES[extname(found)] ?? 'application/octet-stream', 'content-length': body.length, 'cache-control': found.includes('/_next/static/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
        res.end(req.method === 'HEAD' ? undefined : body);
      }).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
      return;
    }
    res.writeHead(404).end('Not found');
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const m = (req.url ?? '').split('?')[0]!.match(ROOM_CODE);
    if (!m) { socket.write('HTTP/1.1 404 Not Found\r\n\r\n'); socket.destroy(); return; }
    if (!originOk(req.headers.origin)) { socket.write('HTTP/1.1 403 Forbidden\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, (ws) => connect(m[1]!, ws));
  });

  function connect(code: string, ws: WebSocket) {
    const r = room(code);
    let note: { id?: number; saver?: boolean } | null = null;
    const sock: RoomSocket = {
      send: (data) => ws.send(data),
      close: (c) => ws.close(c === 1005 || c === 1006 || c === undefined ? 1000 : c),
      attach: (n) => { note = n; },
      attachment: () => note,
    };
    r.sockets.add(sock);
    void r.core.setCode(code);
    // One message at a time per room, like a Durable Object, so two quick messages never interleave their reads and writes.
    let queue: Promise<unknown> = Promise.resolve();
    const turn = (f: () => Promise<void>) => { queue = queue.then(f).catch((e) => console.error('room error', e)); return queue; };
    ws.on('message', (raw, isBinary) => { if (!isBinary) void turn(() => r.core.message(sock, raw.toString())); });
    const gone = (f: (s: RoomSocket) => Promise<void>) => { r.sockets.delete(sock); void turn(() => f(sock)); };
    ws.on('close', (c) => gone((s) => r.core.closed(s, c)));
    ws.on('error', () => gone((s) => r.core.errored(s)));
  }

  return new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
    void boot.then(() => server.listen(opts.port ?? 8787, opts.host ?? '0.0.0.0', () => {
      const addr = server.address();
      resolve({
        port: typeof addr === 'object' && addr ? addr.port : opts.port ?? 8787,
        close: () => new Promise((done) => { for (const r of rooms.values()) { if (r.saved) r.storage.stop(); else void r.storage.deleteAlarm(); } for (const t of tournaments.values()) t.storage.stop(); wss.clients.forEach((c) => c.terminate()); server.close(() => done()); }),
      });
    }));
  });
}

// Run directly: node dist/host.cjs
if (typeof require !== 'undefined' && require.main === module) {
  const env = process.env;
  startHost({
    port: Number(env.PORT) || 8787, host: env.HOST || '0.0.0.0', allowedOrigins: env.ALLOWED_ORIGINS,
    idleMs: Number(env.IDLE_MS) || undefined, botStepMs: Number(env.BOT_STEP_MS) || undefined, staticDir: env.STATIC_DIR, tournamentAdmins: env.TOURNAMENT_ADMINS, dataDir: env.DATA_DIR,
  }).then((h) => console.log(`Lagos Tycoon rooms listening on port ${h.port}`));
}
