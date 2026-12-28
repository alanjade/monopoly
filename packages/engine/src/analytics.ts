/**
 * Anonymous usage analytics: what an event may contain, and how the server stores it.
 *
 * The web app builds events from this schema and the Worker checks every incoming one against it, so the rule is in one
 * place: an event carries a name and a few fixed-vocabulary fields (a game, a mode, a result, a count, a duration, a
 * screen). It can never carry a name, a room code, an email, free text or an IP address, because there is nowhere in the
 * schema to put one and anything outside it is dropped. The only identifier is a random per-install id (`iid`) that is
 * not linked to a profile or account and that the player can reset.
 *
 * Platform neutral, like the rest of this package: no Cloudflare or browser types here.
 */

export const USAGE_EVENTS = ['app_open', 'screen', 'game_start', 'game_finish', 'room_create', 'room_join', 'invite_share', 'error'] as const;
export type UsageEventName = (typeof USAGE_EVENTS)[number];

export const USAGE_GAMES = ['tycoon', 'ludo', 'whot', 'draughts', 'ayo', 'snakes', 'tictactoe'] as const;
export type UsageGame = (typeof USAGE_GAMES)[number];

/** Who the player was playing: a bot, other people on this phone, or other people online. */
export const USAGE_VS = ['bot', 'local', 'online'] as const;
export const USAGE_RESULTS = ['win', 'loss', 'draw'] as const;
export const USAGE_HOW = ['share', 'copy'] as const;
export const USAGE_ERRORS = ['js', 'room', 'promise'] as const;
export const USAGE_LANGS = ['en', 'pcm', 'yo', 'ig', 'ha'] as const;

/** The screens an event may name. Anything else (a tournament's name, a room code in a path) is reported as `/other`. */
export const USAGE_SCREENS = [
  '/', '/tycoon', '/setup', '/play', '/ludo', '/draughts', '/whot', '/ayo', '/snakes', '/tictactoe', '/online', '/join', '/room', '/host', '/profile',
  '/settings', '/language', '/access', '/rules', '/tutorial', '/signin', '/tournament', '/other',
] as const;

export interface UsageEvent {
  name: UsageEventName;
  game?: UsageGame;
  /** The game's mode (Ludo Naija, Draughts classic, ...). A short lowercase word. */
  mode?: string;
  vs?: (typeof USAGE_VS)[number];
  result?: (typeof USAGE_RESULTS)[number];
  /** How many players. */
  players?: number;
  /** How long a game took. */
  seconds?: number;
  path?: (typeof USAGE_SCREENS)[number];
  how?: (typeof USAGE_HOW)[number];
  kind?: (typeof USAGE_ERRORS)[number];
  lang?: (typeof USAGE_LANGS)[number];
  /** The app version, e.g. "0.1.0". */
  v?: string;
  /** Opened from the home screen (an installed app) rather than a browser tab. */
  standalone?: boolean;
}

/** The most events in one request. Cloudflare allows 25 data points per Worker request; this stays under it. */
export const MAX_BATCH = 20;
export const MAX_SECONDS = 12 * 3600;
const IID = /^[0-9a-f]{16}$/;
const WORD = /^[a-z0-9-]{1,16}$/;
const VERSION = /^[0-9a-z.-]{1,16}$/;

const oneOf = <T extends string>(list: readonly T[], v: unknown): T | undefined => (typeof v === 'string' ? list.find((x) => x === v) : undefined);
const count = (v: unknown, max: number): number | undefined => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : undefined);

/** The screen an event is about, from any pathname or URL: query strings and deeper segments are dropped. */
export function cleanPath(raw: unknown): (typeof USAGE_SCREENS)[number] {
  if (typeof raw !== 'string') return '/other';
  const path = raw.split(/[?#]/)[0]!;
  const first = path.split('/').filter(Boolean)[0];
  const top = first === undefined ? '/' : `/${first}`;
  return oneOf(USAGE_SCREENS, top) ?? '/other';
}

/** One event as a player's phone or a stranger's script sent it, or null when it is not one of ours. Unknown fields are dropped. */
export function cleanEvent(raw: unknown): UsageEvent | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const name = oneOf(USAGE_EVENTS, r.name);
  if (!name) return null;
  const e: UsageEvent = { name };
  const game = oneOf(USAGE_GAMES, r.game); if (game) e.game = game;
  if (typeof r.mode === 'string' && WORD.test(r.mode)) e.mode = r.mode;
  const vs = oneOf(USAGE_VS, r.vs); if (vs) e.vs = vs;
  const result = oneOf(USAGE_RESULTS, r.result); if (result) e.result = result;
  const players = count(r.players, 8); if (players !== undefined && players >= 1) e.players = players;
  const seconds = count(r.seconds, MAX_SECONDS); if (seconds !== undefined) e.seconds = seconds;
  if (typeof r.path === 'string') e.path = cleanPath(r.path);
  const how = oneOf(USAGE_HOW, r.how); if (how) e.how = how;
  const kind = oneOf(USAGE_ERRORS, r.kind); if (kind) e.kind = kind;
  const lang = oneOf(USAGE_LANGS, r.lang); if (lang) e.lang = lang;
  if (typeof r.v === 'string' && VERSION.test(r.v)) e.v = r.v;
  if (r.standalone === true) e.standalone = true;
  return e;
}

/** A request body: `{ iid, events: [...] }`. Bad events are dropped; a bad id or shape refuses the lot. */
export function cleanBatch(raw: unknown): { iid: string; events: UsageEvent[] } | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { iid?: unknown; events?: unknown };
  if (typeof r.iid !== 'string' || !IID.test(r.iid) || !Array.isArray(r.events)) return null;
  const events = r.events.slice(0, MAX_BATCH).map(cleanEvent).filter((e): e is UsageEvent => e !== null);
  return { iid: r.iid, events };
}

/** The shape of one Analytics Engine data point. */
export interface DataPoint { indexes: [string]; blobs: string[]; doubles: number[] }

/**
 * How a usage event is stored. The columns are fixed, so a query can rely on them:
 *   index1  the install id (what unique players are counted from)
 *   blob1 name  blob2 game  blob3 mode  blob4 vs  blob5 result  blob6 language  blob7 screen  blob8 how or kind  blob9 version
 *   double1 players  double2 seconds  double3 installed app (1) or browser tab (0)
 */
export function usagePoint(e: UsageEvent, iid: string): DataPoint {
  return {
    indexes: [iid],
    blobs: [e.name, e.game ?? '', e.mode ?? '', e.vs ?? '', e.result ?? '', e.lang ?? '', e.path ?? '', e.how ?? e.kind ?? '', e.v ?? ''],
    doubles: [e.players ?? 0, e.seconds ?? 0, e.standalone ? 1 : 0],
  };
}

/** Server-side health events: what the rooms server and the front Worker count about themselves. */
export const HEALTH_EVENTS = ['room_start', 'room_rematch', 'room_join', 'room_error', 'events_in', 'events_rejected', 'origin_refused'] as const;
export type HealthEventName = (typeof HEALTH_EVENTS)[number];
export interface HealthFields {
  /** The game kind of the room ('monopoly', 'ludo', ...). */
  game?: string;
  /** An error code, or why a request was refused. A short word. */
  detail?: string;
  players?: number;
  /** How many of something (events accepted in one request, ...). Defaults to 1. */
  n?: number;
}

const DETAIL = /^[a-z0-9_]{1,24}$/;
const GAME_KIND = /^[a-z]{1,12}$/;

/**
 * How a health event is stored:
 *   index1  the event name   blob1 name  blob2 game  blob3 detail   double1 players  double2 n
 */
export function healthPoint(name: HealthEventName, f: HealthFields = {}): DataPoint {
  return {
    indexes: [name],
    blobs: [name, f.game !== undefined && GAME_KIND.test(f.game) ? f.game : '', f.detail !== undefined && DETAIL.test(f.detail) ? f.detail : ''],
    doubles: [f.players ?? 0, f.n ?? 1],
  };
}
