import { cleanMode } from './tictactoe';
import type { Mode as TicTacToeMode } from './tictactoe';
/**
 * Room lobby rules, kept pure so the Durable Object stays thin and these can be unit tested.
 * Members have a stable `id` (never reused in a room). Seats are assigned from the member order when the game starts.
 */
import type { BotLevel } from './bots';
import { ELIMINATION_MIN_PLAYERS, cleanRules } from './whot';
import type { WhotRules } from './whot';
import { MODES as DRAUGHTS_MODES } from './draughts';
import type { Mode as DraughtsMode } from './draughts';
import { MODES } from './ludo';
import type { Mode } from './ludo';

export const PLAYER_COLORS = ['#0B6B3A', '#D4468B', '#F28C28', '#7EC8E3', '#2D4F9E', '#D9342B'];
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
export const NAME_MAX = 14;
/** How long a dropped player's seat is held before a bot plays it. */
export const SEAT_HOLD_MS = 5 * 60 * 1000;
/** How long a dropped player's place is kept in the lobby, before the game starts. */
export const LOBBY_HOLD_MS = 2 * 60 * 1000;
/** Turns in a row a connected player may let the move clock run out before a bot plays for them. */
export const MISSED_TURNS_LIMIT = 2;
/** A room nobody is connected to is deleted after this long. */
export const IDLE_MS = 24 * 60 * 60 * 1000;

export interface Member { id: number; name: string; color: string; token: string; ready: boolean; connected: boolean; bot: BotLevel | null; offlineSince: number | null;
  /** Turns in a row let go by the move clock (absent in older saves), and the last one counted so a turn counts once. */
  missed?: number; missedTurn?: string;
  /** Who the player is when they joined signed in (Supabase user id). Only the room sees it; `toPublic` leaves it out. */
  userId?: string }
export type GameKind = 'monopoly' | 'ludo' | 'draughts' | 'whot' | 'ayo' | 'snakes' | 'tictactoe';
/** Most players a room of this game seats. */
export const MAX_BY_GAME: Record<GameKind, number> = { monopoly: MAX_PLAYERS, ludo: 4, draughts: 2, whot: 8, ayo: 2, snakes: 4, tictactoe: 2 };
export const maxOf = (l: LobbyData): number => MAX_BY_GAME[l.game ?? 'monopoly'];

/** The settings the host picks in a Monopoly or Ludo lobby, shown to everyone in it. */
export interface LobbySetup { startCash: number; jackpot: boolean; auctionOnDecline: boolean; buildEvenly: boolean; turnSeconds: number; mode: Mode }

export function cleanSetup(raw: unknown): LobbySetup {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Partial<LobbySetup>;
  return {
    startCash: typeof x.startCash === 'number' && Number.isFinite(x.startCash) ? Math.min(5000, Math.max(500, Math.round(x.startCash))) : 1500,
    jackpot: x.jackpot === true,
    auctionOnDecline: x.auctionOnDecline !== false,
    buildEvenly: x.buildEvenly !== false,
    turnSeconds: [30, 60, 90, 120].includes(x.turnSeconds as number) ? x.turnSeconds! : 0,
    mode: MODES.includes(x.mode as Mode) ? x.mode! : 'naija',
  };
}

export interface LobbyData { /** Tic-tac-toe rooms: the mode the host picked (classic when absent). */ tictactoe?: TicTacToeMode; /** Absent until the host changes a setting. */ setup?: LobbySetup; /** Whot! rooms: the house rules the host has chosen so far (the classic game when absent). */ whot?: WhotRules; /** Draughts rooms: the mode the host picked (classic when absent). */ draughts?: DraughtsMode; /** Draughts rooms: the local rules the host has switched on. They count in classic mode only. */ draughtsRules?: DraughtsRules; /** Which game this room plays; rooms from before Ludo have none and are Monopoly. */ game?: GameKind; members: Member[]; hostId: number | null; nextId: number; started: boolean; /** Shown in the public room list while it waits for players (chosen by whoever made the room). */ public?: boolean }

/** What clients see. Never includes tokens. */
export interface PublicMember { id: number; name: string; color: string; ready: boolean; connected: boolean; host: boolean }
export interface PublicLobby { code: string; /** Tic-tac-toe rooms only. */ tictactoe?: TicTacToeMode; /** Monopoly and Ludo. Absent from older servers. */ setup?: LobbySetup; /** Whot! rooms: the house rules for the game, as the host has set them. Absent from older servers: the classic game. */ whot?: WhotRules; /** Draughts rooms: the mode the host picked. Absent from older servers: classic. */ draughts?: DraughtsMode; /** Draughts rooms in classic mode: the local rules. Absent from older servers: none. */ draughtsRules?: DraughtsRules; /** Absent from older servers: Monopoly. */ game?: GameKind; max: number; started: boolean; members: PublicMember[] }

export type LobbyErrorCode = 'full' | 'started' | 'not_host' | 'need_players' | 'not_ready' | 'unknown_member';
export class LobbyError extends Error {
  constructor(public code: LobbyErrorCode, message: string) { super(message); }
}

export const emptyLobby = (): LobbyData => ({ members: [], hostId: null, nextId: 1, started: false });

export function cleanName(raw: unknown, taken: string[], fallbackNo: number): string {
  const base = (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : '').slice(0, NAME_MAX) || `Player ${fallbackNo}`;
  const used = new Set(taken.map((n) => n.toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  for (let k = 2; ; k++) {
    const suffix = ` ${k}`;
    const candidate = base.slice(0, NAME_MAX - suffix.length) + suffix;
    if (!used.has(candidate.toLowerCase())) return candidate;
  }
}

export function pickColor(want: unknown, taken: string[]): string {
  const free = PLAYER_COLORS.filter((c) => !taken.includes(c));
  if (typeof want === 'string' && free.includes(want)) return want;
  return free[0] ?? PLAYER_COLORS[0]!;
}

export interface JoinResult { member: Member; reconnected: boolean }

/**
 * Add a player, or reattach one who already holds `token`.
 * Throws LobbyError('full') / ('started') for newcomers.
 */
export function join(l: LobbyData, hello: { name?: unknown; color?: unknown; token?: unknown }, newToken: string): JoinResult {
  if (typeof hello.token === 'string') {
    const m = l.members.find((x) => x.token === hello.token);
    if (m) {
      m.connected = true; m.offlineSince = null; m.bot = null; m.missed = 0;
      // Back in the lobby after a drop: a guest says they are ready again.
      if (!l.started) m.ready = m.id === l.hostId;
      return { member: m, reconnected: true };
    }
  }
  if (l.started) throw new LobbyError('started', 'That game has already started.');
  if (l.members.length >= maxOf(l)) throw new LobbyError('full', 'This room is full.');
  const member: Member = {
    id: l.nextId++,
    name: cleanName(hello.name, l.members.map((m) => m.name), l.members.length + 1),
    color: pickColor(hello.color, l.members.map((m) => m.color)),
    token: newToken,
    ready: false,
    connected: true,
    bot: null,
    offlineSince: null,
  };
  l.members.push(member);
  if (l.hostId === null) { l.hostId = member.id; member.ready = true; }
  return { member, reconnected: false };
}

/** The host sets the settings of a Monopoly or Ludo room, any time before the game starts. */
export function setSetup(l: LobbyData, byId: number, setup: unknown): void {
  if (byId !== l.hostId) throw new LobbyError('not_host', 'Only the host can do that.');
  const game = l.game ?? 'monopoly';
  if (l.started || (game !== 'monopoly' && game !== 'ludo')) return;
  l.setup = cleanSetup(setup);
}

/** The host sets the house rules of a Whot! room, any time before the game starts. */
export function setWhotRules(l: LobbyData, byId: number, rules: unknown): void {
  if (byId !== l.hostId) throw new LobbyError('not_host', 'Only the host can do that.');
  if (l.game !== 'whot' || l.started) return;
  const clean = cleanRules(rules);
  // Knockout rounds and Finish order need three players: with fewer in the room the host stays on Classic.
  if (l.members.length < ELIMINATION_MIN_PLAYERS) delete clean.mode;
  l.whot = clean;
}

export const cleanDraughtsMode = (raw: unknown): DraughtsMode => (typeof raw === 'string' && Object.hasOwn(DRAUGHTS_MODES, raw) ? (raw as DraughtsMode) : 'classic');

/** The host picks the mode of a Draughts room, any time before the game starts. */
export function setDraughtsMode(l: LobbyData, byId: number, mode: unknown): void {
  if (byId !== l.hostId) throw new LobbyError('not_host', 'Only the host can do that.');
  if (l.game !== 'draughts' || l.started) return;
  l.draughts = cleanDraughtsMode(mode);
}

/** The host picks the mode of a Tic-tac-toe room, any time before the game starts. */
export function setTicTacToeMode(l: LobbyData, byId: number, mode: unknown): void {
  if (byId !== l.hostId) throw new LobbyError('not_host', 'Only the host can do that.');
  if (l.game !== 'tictactoe' || l.started) return;
  l.tictactoe = cleanMode(mode);
}

export interface DraughtsRules { backward: boolean; majority: boolean }
export const cleanDraughtsRules = (raw: unknown): DraughtsRules => {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Partial<Record<keyof DraughtsRules, unknown>>;
  return { backward: r.backward === true, majority: r.majority === true };
};

/** The host switches the local rules of a Draughts room, any time before the game starts. */
export function setDraughtsRules(l: LobbyData, byId: number, rules: unknown): void {
  if (byId !== l.hostId) throw new LobbyError('not_host', 'Only the host can do that.');
  if (l.game !== 'draughts' || l.started) return;
  l.draughtsRules = cleanDraughtsRules(rules);
}

export function setReady(l: LobbyData, id: number, ready: boolean): void {
  const m = l.members.find((x) => x.id === id);
  if (!m) throw new LobbyError('unknown_member', 'You are not in this room.');
  if (!l.started && id !== l.hostId) m.ready = ready;
}

/** The player a host passes the room to: first connected member in join order, else first member. */
function successor(l: LobbyData, leavingId: number): Member | undefined {
  const others = l.members.filter((m) => m.id !== leavingId);
  return others.find((m) => m.connected) ?? others[0];
}

/**
 * A socket closed, or (`left`) the player chose to leave. Before the game starts, leaving frees the place at once, while a
 * dropped connection keeps it for LOBBY_HOLD_MS. Once the game has started the seat is kept (marked offline) so they can
 * reconnect with their token. Returns the new host when hosting moved.
 */
export function disconnect(l: LobbyData, id: number, now: number = Date.now(), left = false): Member | null {
  const m = l.members.find((x) => x.id === id);
  if (!m) return null;
  const gone = left && !l.started;
  if (gone) l.members = l.members.filter((x) => x.id !== id);
  else { m.connected = false; m.offlineSince = now; if (!l.started) m.ready = false; }
  if (l.hostId !== id) return null;
  const next = successor(l, id);
  if (next?.connected) { l.hostId = next.id; next.ready = true; return next; }
  if (gone) l.hostId = next?.id ?? null; // nobody online: otherwise the dropped host keeps the room
  return null;
}

/** Throws unless `id` may start the game now. */
export function assertCanStart(l: LobbyData, id: number): void {
  if (l.started) throw new LobbyError('started', 'The game has already started.');
  if (id !== l.hostId) throw new LobbyError('not_host', 'Only the host can start the game.');
  if (l.members.length < MIN_PLAYERS) throw new LobbyError('need_players', 'Wait for at least one more player.');
  if (l.game === 'whot' && cleanRules(l.whot).mode && l.members.length < ELIMINATION_MIN_PLAYERS) throw new LobbyError('need_players', 'Knockout rounds and Finish order need at least 3 players.');
  const waiting = l.members.find((m) => !m.ready);
  if (waiting) throw new LobbyError('not_ready', `${waiting.name} is not ready yet.`);
}

export const toPublic = (l: LobbyData, code: string): PublicLobby => ({
  code, game: l.game ?? 'monopoly', max: maxOf(l), started: l.started, ...((l.game ?? 'monopoly') === 'monopoly' || l.game === 'ludo' ? { setup: cleanSetup(l.setup) } : {}), ...(l.game === 'whot' ? { whot: cleanRules(l.whot) } : {}), ...(l.game === 'draughts' ? { draughts: cleanDraughtsMode(l.draughts), draughtsRules: cleanDraughtsRules(l.draughtsRules) } : {}),
  ...(l.game === 'tictactoe' ? { tictactoe: cleanMode(l.tictactoe) } : {}),
  members: l.members.map((m) => ({ id: m.id, name: m.name, color: m.color, ready: m.ready, connected: m.connected, host: m.id === l.hostId })),
});

/** Host hands an offline player's seat to a bot now. */
export function takeover(l: LobbyData, byId: number, targetId: number, level: BotLevel = 'balanced'): void {
  if (byId !== l.hostId) throw new LobbyError('not_host', 'Only the host can do that.');
  const m = l.members.find((x) => x.id === targetId);
  if (!m || !l.started || m.connected) throw new LobbyError('unknown_member', 'That player is online.');
  m.bot = level;
}

/**
 * The move clock ran out on `id`'s turn (`turnKey` names that turn, so several clocks in one turn count once).
 * After MISSED_TURNS_LIMIT turns in a row a bot takes the seat. Returns true when that just happened.
 */
export function recordMiss(l: LobbyData, id: number, turnKey: string): boolean {
  const m = l.members.find((x) => x.id === id);
  if (!m || !l.started || m.bot || m.missedTurn === turnKey) return false;
  m.missedTurn = turnKey; m.missed = (m.missed ?? 0) + 1;
  if (m.missed < MISSED_TURNS_LIMIT) return false;
  m.bot = 'balanced';
  return true;
}

/** The player did something themselves: their run of missed turns starts again. */
export function recordActivity(l: LobbyData, id: number): void {
  const m = l.members.find((x) => x.id === id);
  if (m) m.missed = 0;
}

/** A connected player takes their seat back from a bot (one that took over after missed turns). */
export function takeBack(l: LobbyData, id: number): void {
  const m = l.members.find((x) => x.id === id);
  if (!m || !l.started || !m.connected) throw new LobbyError('unknown_member', 'You are not in this game.');
  m.bot = null; m.missed = 0; m.missedTurn = undefined;
}

/** Bots take the seats of players who stayed offline past the hold; in the lobby their place is freed. Returns who changed. */
export function expire(l: LobbyData, now: number): Member[] {
  const out: Member[] = [];
  for (const m of [...l.members]) {
    if (m.connected || m.bot || m.offlineSince === null || m.offlineSince + holdFor(l) > now) continue;
    if (l.started) m.bot = 'balanced';
    else disconnect(l, m.id, now, true);
    out.push(m);
  }
  return out;
}

const holdFor = (l: LobbyData): number => (l.started ? SEAT_HOLD_MS : LOBBY_HOLD_MS);

/** When the next held seat runs out (ms epoch), or null. */
export function nextDeadline(l: LobbyData): number | null {
  const ds = l.members.filter((m) => !m.connected && !m.bot && m.offlineSince !== null).map((m) => m.offlineSince! + holdFor(l));
  return ds.length ? Math.min(...ds) : null;
}

/** Bot levels by engine seat, for playBots. */
export function botSeats(l: LobbyData, seatIds: number[]): Record<number, BotLevel> {
  const out: Record<number, BotLevel> = {};
  seatIds.forEach((id, seat) => { const m = l.members.find((x) => x.id === id); if (m?.bot) out[seat] = m.bot; });
  return out;
}

/** Milliseconds of hold left for a player who is offline and not yet replaced. */
export function holdLeft(m: Member, now: number): number | null {
  return !m.connected && !m.bot && m.offlineSince !== null ? Math.max(0, m.offlineSince + SEAT_HOLD_MS - now) : null;
}

/** The soonest of several optional deadlines (ms epoch). */
export const earliest = (...ts: (number | null)[]): number | null => {
  const xs = ts.filter((t): t is number => t !== null);
  return xs.length ? Math.min(...xs) : null;
};

/* ---------- public room list ---------- */

/** What the Join screen shows for an open public room. */
export interface PublicRoom { code: string; host: string; players: number; max: number; /** Absent in older listings: Monopoly. */ game?: GameKind }
export interface RegistryEntry extends PublicRoom { at: number }
/** A listing not refreshed for this long is dropped (rooms refresh it whenever someone joins, leaves or readies). */
export const PUBLIC_ROOM_TTL_MS = 30 * 60 * 1000;

/** The listing for this room, or null when it should not be listed: private, started, full or empty of people. */
export function listing(l: LobbyData, code: string): PublicRoom | null {
  if (!l.public || l.started || l.members.length >= maxOf(l) || !l.members.some((m) => m.connected)) return null;
  const host = l.members.find((m) => m.id === l.hostId) ?? l.members[0];
  return host ? { code, host: host.name, players: l.members.length, max: maxOf(l), game: l.game ?? 'monopoly' } : null;
}

/** The rooms to show: fresh and not full, newest first. */
export function openRooms(entries: RegistryEntry[], now: number, limit = 20): PublicRoom[] {
  return entries
    .filter((e) => e.at + PUBLIC_ROOM_TTL_MS > now && e.players < e.max)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
    .map(({ code, host, players, max, game }) => ({ code, host, players, max, ...(game ? { game } : {}) }));
}
