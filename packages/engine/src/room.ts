import type { HealthEventName, HealthFields } from './analytics';
import { CHAT_GAP_MS, CHAT_KEEP, isQuickChat } from './chat';
import type { ChatMsg } from './chat';
import { canAct, clone, createGame, reduce, resign } from './engine';
import type { GameOptions } from './engine';
import { botAction, playBots, waitingFor } from './bots';
import type { BotLevel } from './bots';
import { IDLE_MS, LobbyError, MISSED_TURNS_LIMIT, maxOf, assertCanStart, botSeats, disconnect, earliest, emptyLobby, expire, holdLeft, join, listing, nextDeadline, recordActivity, recordMiss, setReady, setSetup, setDraughtsMode, setTicTacToeMode, cleanDraughtsMode, setDraughtsRules, cleanDraughtsRules, setWhotRules, takeBack, takeover, toPublic } from './lobby';
import type { GameKind, LobbyData, Member, RegistryEntry } from './lobby';
import type { ClientMsg, RoomSeat, ServerMsg } from './protocol';
import { slimState } from './saver';
import type { LimitInfo, RoomGate } from './gate';
import { dueAction, dueSeat } from './timers';
import type { Action, GameState } from './types';
import * as ludo from './ludo';
import * as draughts from './draughts';
import * as whot from './whot';
import * as ayo from './ayo';
import * as tictactoe from './tictactoe';
import * as snakes from './snakes';

/** Where a room keeps things. A Durable Object's storage fits this as it is; a phone or laptop host can use memory or a file. */
export interface RoomStorage {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(entries: Record<string, unknown>): Promise<unknown>;
  put(key: string, value: unknown): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  deleteAll(): Promise<unknown>;
  setAlarm(at: number): Promise<unknown>;
  deleteAlarm(): Promise<unknown>;
}

/** One connected player's socket, whatever carries it. `attach` keeps a small note (who it is) with the socket. */
export interface RoomSocket {
  send(data: string): void;
  close(code?: number): void;
  attach(note: { id: number; saver: boolean }): void;
  attachment(): { id?: number; saver?: boolean } | null;
}

/** Everything a room needs from the place it runs. */
export interface RoomIO {
  storage: RoomStorage;
  /** Counts what the room does (games started, errors sent, players joining), for the server's own health numbers. Left out: nothing is counted. Never carries a name or a code. */
  metric?(name: HealthEventName, fields?: HealthFields): void;
  /** The sockets that are open right now. The same socket must always be the same object. */
  sockets(): RoomSocket[];
  /** The public room list. Best effort: the game never waits on it. */
  registry: { upsert(entry: { code: string; host: string; players: number; max: number; game?: GameKind }): Promise<unknown>; remove(code: string): Promise<unknown> };
  /** Test overrides: how long an empty room is kept, and the pause between bot moves (ms). */
  idleMs?: number;
  botStepMs?: number;
  /** Test override: how long a person has for each Draughts step (ms). */
  draughtsMoveMs?: number;
  /** Test override: how long a person has for each Whot! move (ms). */
  whotMoveMs?: number;
  /** Test override: how long the table sees a finished knockout round before the next is dealt (ms). */
  whotRoundMs?: number;
  /** Test override: how long a person has for each Ayò move (ms). */
  ayoMoveMs?: number;
  tttMoveMs?: number;
  /** Test override: how long a person has for each Snakes and Ladders roll (ms). */
  snakesMoveMs?: number;
  /** The daily limit on finished online games. Left out, the room has no limit and counts nothing. */
  gate?: RoomGate;
  /** Tells the tournament what happened in its match room. `over` means the match needs no more games. */
  report?(match: MatchConfig, report: MatchReport): Promise<{ over: boolean }>;
}

/** Who counts a finished game in this room, and who has been counted already (member ids). */
interface Ledger { users: Record<number, string>; counted: number[]; /** Names this one game, so that a client records each rematch once. */ gid?: string }
const newLedger = (users: Record<number, string>): Ledger => ({ users, counted: [], gid: crypto.randomUUID() });

/** A tournament match this room is for. Set by the tournament, never by a player. */
export interface MatchConfig { tournament: string; key: string; game: 'draughts' | 'whot'; mode: draughts.Mode; /** `table`: one Whot! game for 2 to 4 players, ranked at the end. Otherwise a two-player match. */ format?: 'table'; players: { userId: string; name: string }[] }
/** `arrive` and `begin` track who showed up; `result` is one finished game (`winner` null for a draw). */
export type MatchReport = { type: 'arrive'; userId: string } | { type: 'begin' } | { type: 'result'; winner: string | null; tiebreak: string | null }
  /** A finished table game: every player's account id, best first. */
  | { type: 'ranking'; order: string[] };
/** Pause between the games of a match, and before a failed report is tried again (ms). */
const NEXT_GAME_MS = 8000;

export const ROOM_CODE = /^\/room\/([A-Z0-9]{6})$/;
const MAX_MESSAGE = 4000;
/** Pause before each bot move, so clients can animate one move at a time. */
const BOT_STEP_MS = 800;
/** A new game in the mode the host picked. */
const draughtsStart = (l: LobbyData): draughts.Draughts => {
  const mode = cleanDraughtsMode(l.draughts);
  // The preset modes fix their own rules; the host's switches are for classic only.
  return draughts.newGame(true, mode === 'classic' ? cleanDraughtsRules(l.draughtsRules) : draughts.MODES[mode]);
};
/** Draughts: how long a person has for each step (a jump in a chain is a step of its own). */
const DRAUGHTS_MOVE_MS = 60_000;
/** The draughts level a seat's bot plays at. Seats a bot takes over play 'balanced'. */
const DRAUGHTS_LEVEL: Record<BotLevel, draughts.Level> = { cautious: 'easy', balanced: 'medium', aggressive: 'hard' };
/** Whot!: how long a person has to play a card or pick. */
const WHOT_TURN_MS = 45_000;
/** Whot! knockout: how long everyone sees who was knocked out before the next round is dealt. */
const WHOT_ROUND_MS = 8_000;
/** Ludo: how long a person has for each roll or move. (An unusable roll stays on the table for 1.4 bot steps.) */
const LUDO_TURN_MS = 45_000;

/** Snakes and Ladders: how long a person has to roll. A bot rolls after 2 bot steps, so the counter has time to walk. */
const SNAKES_TURN_MS = 30_000;
const SNAKES_BOT_PAUSE = 2;

/** Whot!: a bot waits this many bot steps before it plays, so the card it plays can be seen before the next move comes. */
const WHOT_BOT_PAUSE = 1.5;

/** Ayò: how long a person has for each move. */
const AYO_MOVE_MS = 60_000;
const TTT_MOVE_MS = 30_000;
const TTT_BOT_PAUSE = 2;
const TTT_LEVEL: Record<BotLevel, tictactoe.Level> = { cautious: 'easy', balanced: 'medium', aggressive: 'hard' };
/** Bot steps an Ayò bot waits, so the other phone can finish dropping the seeds of the last move. */
const AYO_BOT_PAUSE = 4;
/** The Ayò level a seat's bot plays at. */
const AYO_LEVEL: Record<BotLevel, ayo.Level> = { cautious: 'easy', balanced: 'medium', aggressive: 'hard' };

const clamp = (n: unknown, lo: number, hi: number, fallback: number): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;

function cleanOptions(o: GameOptions | undefined): GameOptions {
  return {
    startCash: clamp(o?.startCash, 500, 5000, 1500),
    jackpot: o?.jackpot === true,
    auctionOnDecline: o?.auctionOnDecline !== false,
    buildEvenly: o?.buildEvenly !== false,
    turnSeconds: [30, 60, 90, 120].includes(o?.turnSeconds as number) ? o!.turnSeconds : 0,
  };
}

/**
 * One room: lobby, game, chat, clocks and bots. It knows nothing about Cloudflare. The host calls `message`, `closed`, `errored`
 * and `alarm`, and the room answers through the sockets and storage it was given. Do NOT use timers here; ask for an alarm instead.
 *
 * Stored: `lobby` (members, tokens, host), `seatIds` (member id per engine seat, fixed at start), `state` (engine state).
 * A socket's note is `{ id, saver }`: the member id it joined as, and whether it asked for Data saver updates. Tokens are random and only ever sent to their owner.
 */
export class RoomCore {
  code = '';
  /** When each player last spoke (memory only: losing it just resets a one second limit). */
  private lastChat = new Map<number, number>();

  constructor(private io: RoomIO) {}

  /** Restore the code after the host has been asleep. */
  async load(): Promise<void> { this.code = (await this.io.storage.get<string>('code')) ?? ''; }

  /** The code in the address of a new connection. */
  async setCode(code: string): Promise<void> {
    if (code !== this.code) { this.code = code; await this.io.storage.put('code', code); }
  }

  private lobby = async (): Promise<LobbyData> => (await this.io.storage.get<LobbyData>('lobby')) ?? emptyLobby();
  private idOf = (ws: RoomSocket): number | null => ws.attachment()?.id ?? null;
  private send = (ws: RoomSocket, msg: ServerMsg): void => {
    if (msg.t === 'error') this.metric('room_error', { detail: msg.code });
    try { ws.send(JSON.stringify(msg)); } catch { /* socket already gone */ }
  };
  /** Never lets counting get in the way of a game. */
  private metric = (name: HealthEventName, fields?: HealthFields): void => { try { this.io.metric?.(name, fields); } catch { /* best effort */ } };
  private everyone = (msg: ServerMsg): void => { for (const ws of this.io.sockets()) this.send(ws, msg); };

  private seatsOf(l: LobbyData, seatIds: number[]): RoomSeat[] {
    return seatIds.map((id) => {
      const m = l.members.find((x) => x.id === id)!;
      return { id, name: m.name, color: m.color, connected: m.connected, bot: !!m.bot, holdLeft: holdLeft(m, Date.now()) };
    });
  }

  /**
   * Bots move one action per alarm (see botDeadline and playBotStep), never in a burst, so the UI can show each move.
   * The bot level of the seat the game is waiting on, or null when a human (or nobody) has to act.
   */
  private async botToAct(l: LobbyData, state: GameState): Promise<{ seat: number; level: BotLevel } | null> {
    if (state.phase === 'over') return null;
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const seat = waitingFor(state);
    const level = botSeats(l, seatIds)[seat];
    return level === undefined || !botAction(state, seat, level) ? null : { seat, level };
  }

  private botStepMs = (): number => this.io.botStepMs ?? BOT_STEP_MS;

  /**
   * When the next bot move is due. Kept in storage under the move it belongs to, so rescheduling for another
   * reason (a chat, someone disconnecting) does not push the move back.
   */
  private async botDeadline(l: LobbyData): Promise<number | null> {
    const state = await this.io.storage.get<GameState>('state');
    const who = state ? await this.botToAct(l, state) : null;
    if (!state || !who) { await this.io.storage.delete('botAt'); return null; }
    const key = `${state.log.length}:${who.seat}:${state.phase}`;
    const cur = await this.io.storage.get<{ key: string; at: number }>('botAt');
    if (cur?.key === key) return cur.at;
    // Bots take longer over a trade offer, so the player who made it can see it being considered.
    const at = Date.now() + this.botStepMs() * (state.phase === 'trade' ? 3 : 1);
    await this.io.storage.put('botAt', { key, at });
    return at;
  }

  /** A bot move is due: play exactly one. */
  private async playBotStep(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('botAt');
    if (!at || at.at > Date.now()) return;
    const state = await this.io.storage.get<GameState>('state');
    const who = state ? await this.botToAct(l, state) : null;
    if (state && who) await this.io.storage.put('state', playBots(state, { [who.seat]: who.level }, 1).state);
    await this.io.storage.delete('botAt');
  }

  /** One alarm, set for the next seat hold that runs out. */
  private idleMs = (): number => this.io.idleMs ?? IDLE_MS;

  /** Remember when anyone last did anything, so an abandoned room can be deleted. */
  private async touch(): Promise<void> { await this.io.storage.put('lastActive', Date.now()); }

  /**
   * When the clock running in the game right now (trade offer, auction bid, time per move) runs out.
   * The deadline is kept in storage under the key of that moment, so rescheduling for another reason
   * (someone disconnecting, say) does not give the player extra time.
   */
  private async gameDeadline(): Promise<number | null> {
    const state = await this.io.storage.get<GameState>('state');
    let due = state ? dueAction(state) : null;
    if (state && due) {
      // A player who is away is not on the clock: their seat follows the 5 minute hold instead, and they get a fresh clock when they return.
      const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
      const who = (await this.lobby()).members.find((m) => m.id === seatIds[dueSeat(state)]);
      if (who && !who.connected && !who.bot) due = null;
    }
    if (!due) { await this.io.storage.delete('due'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('due');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('due', { key: due.key, at });
    return at;
  }


  /* ---------- Ludo ---------- */

  /**
   * The room member who plays the colours whose turn it is. Players sit in join order and hands are in the same order,
   * so the n-th member holds the n-th hand.
   */
  private ludoMember(l: LobbyData, seatIds: number[], g: ludo.Ludo): Member | undefined {
    const hand = g.hands.indexOf(ludo.handOf(g, g.turn));
    return l.members.find((m) => m.id === seatIds[hand]);
  }

  /** Which hand (player index) a member holds, or -1. */
  private ludoHandOf = (seatIds: number[], id: number): number => seatIds.indexOf(id);

  /** What the Ludo game is waiting for next: a pass of an unusable roll, a bot move, or a person's clock. */
  private ludoDue(l: LobbyData, g: ludo.Ludo, seatIds: number[], turnNo: number): { key: string; ms: number; kind: 'pass' | 'bot' | 'turn' } | null {
    if (g.winner !== null) return null;
    // Names this exact moment: it changes with every move, so a reschedule for another reason does not restart the clock.
    const key = `${turnNo}:${g.turn}:${g.dice?.join('') ?? '-'}:${g.left.join('')}:${g.pieces.flat().join('.')}`;
    if (ludo.stuck(g)) return { key, ms: Math.round(this.botStepMs() * 1.4), kind: 'pass' };
    const who = this.ludoMember(l, seatIds, g);
    if (who?.bot) return { key, ms: this.botStepMs(), kind: 'bot' };
    if (who && !who.connected) return null; // away: the 5 minute seat hold applies instead
    return { key, ms: LUDO_TURN_MS, kind: 'turn' };
  }

  private async ludoTurnNo(): Promise<number> { return (await this.io.storage.get<number>('lturnNo')) ?? 0; }

  /** Store the new game; count a new turn when the player to move changed (a bonus roll is the same turn). */
  private async putLudo(before: ludo.Ludo, next: ludo.Ludo): Promise<void> {
    if (next.turn !== before.turn) await this.io.storage.put('lturnNo', (await this.ludoTurnNo()) + 1);
    await this.io.storage.put('lstate', next);
  }

  private async ludoRematch(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<ludo.Ludo>('lstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g || g.winner === null || !seatIds.includes(id)) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is no finished game to play again.' }); return; }
    const gate = this.io.gate;
    const userId = l.members.find((m) => m.id === id)?.userId;
    if (gate && userId) {
      try {
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: 'ludo' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    if (seatIds.length < 2) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is nobody left to play against.' }); return; }
    const asked = (await this.io.storage.get<number[]>('lrematch')) ?? [];
    if (!asked.includes(id)) asked.push(id);
    await this.io.storage.put('lrematch', asked);
    await this.startLudoRematch(l, seatIds);
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /** Starts when every person at the table has asked. As in Whot!, an offline player's seat goes to a bot for the new game. */
  private async startLudoRematch(l: LobbyData, seatIds: number[]): Promise<void> {
    const before = await this.io.storage.get<ludo.Ludo>('lstate');
    const asked = (await this.io.storage.get<number[]>('lrematch')) ?? [];
    const member = (sid: number) => l.members.find((m) => m.id === sid);
    if (!before || asked.length === 0 || seatIds.length < 2 || !seatIds.every((sid) => asked.includes(sid) || member(sid)?.bot || !member(sid)?.connected)) return;
    this.metric('room_rematch', { game: 'ludo', players: seatIds.length });
    await this.settle(); // the game that just ended is counted before the next begins
    const users: Record<number, string> = {};
    for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
    for (const sid of seatIds) { const m = member(sid); if (m && !m.bot && !m.connected) m.bot = 'balanced'; }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    // Seats rotate, so someone else starts.
    await this.io.storage.put({ lstate: ludo.newGame(seatIds.length, seed, before.mode), seatIds: [...seatIds.slice(1), seatIds[0]!], ledger: newLedger(users) });
    await this.io.storage.delete('lrematch');
    await this.io.storage.delete('ludoAt');
  }

  private async ludoDeadline(l: LobbyData): Promise<number | null> {
    const g = await this.io.storage.get<ludo.Ludo>('lstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.ludoDue(l, g, seatIds, await this.ludoTurnNo()) : null;
    if (!due) { await this.io.storage.delete('ludoAt'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('ludoAt');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('ludoAt', { key: due.key, at });
    return at;
  }

  /** The Ludo clock ran out: pass an unusable roll, play a bot move, or play for a person who was too slow. */
  private async playLudoDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('ludoAt');
    if (!at || at.at > Date.now()) return;
    const g = await this.io.storage.get<ludo.Ludo>('lstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const turnNo = await this.ludoTurnNo();
    const due = g ? this.ludoDue(l, g, seatIds, turnNo) : null;
    if (g && due && due.key === at.key) {
      const who = this.ludoMember(l, seatIds, g);
      let next = g;
      if (due.kind === 'pass') next = ludo.pass(g);
      else {
        next = g.dice === null ? ludo.rollRandom(g) : ludo.move(g, ludo.botPick(g, who?.bot ?? 'balanced'));
        // A person who let the clock run out: two turns in a row and a bot takes the seat.
        if (due.kind === 'turn' && who) { recordMiss(l, who.id, `${turnNo}`); await this.io.storage.put('lobby', l); }
      }
      await this.putLudo(g, next);
    }
    await this.io.storage.delete('ludoAt');
  }

  /** A move from a player: roll, move one die, or move both dice at once. Anything illegal is refused. */
  private async ludoAct(ws: RoomSocket, l: LobbyData, id: number, msg: Extract<ClientMsg, { t: 'lroll' | 'lmove' | 'lsum' }>): Promise<void> {
    const g = await this.io.storage.get<ludo.Ludo>('lstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g) throw new LobbyError('started', 'The game has not started.');
    const mine = g.winner === null && g.hands.indexOf(ludo.handOf(g, g.turn)) === this.ludoHandOf(seatIds, id);
    const int = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) ? n : -1);
    let next = g;
    if (mine) {
      if (msg.t === 'lroll') next = ludo.rollRandom(g);
      else if (msg.t === 'lmove') next = ludo.move(g, { seat: int(msg.seat), piece: int(msg.piece), die: int(msg.die) });
      else next = ludo.moveSum(g, { seat: int(msg.seat), piece: int(msg.piece) });
    }
    if (next === g) { this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' }); return; }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.putLudo(g, next);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /* ---------- Draughts ---------- */

  /** The room member who plays the side whose turn it is. */
  private draughtsMember(l: LobbyData, seatIds: number[], g: draughts.Draughts): Member | undefined {
    return l.members.find((m) => m.id === seatIds[g.turn]);
  }

  /** What the Draughts game is waiting for next: a bot's step, or a person's clock. */
  private draughtsDue(l: LobbyData, g: draughts.Draughts, seatIds: number[]): { key: string; ms: number; kind: 'bot' | 'turn' } | null {
    if (g.winner !== null || g.draw) return null;
    // Names this exact moment: it changes with every step, so a reschedule for another reason does not restart the clock.
    const key = `${g.turns}:${g.chain ?? '-'}:${g.last.length}`;
    const who = this.draughtsMember(l, seatIds, g);
    if (who?.bot) return { key, ms: this.botStepMs(), kind: 'bot' };
    if (who && !who.connected) return null; // away: the 5 minute seat hold applies instead
    return { key, ms: this.io.draughtsMoveMs ?? DRAUGHTS_MOVE_MS, kind: 'turn' };
  }

  private async draughtsDeadline(l: LobbyData): Promise<number | null> {
    const g = await this.io.storage.get<draughts.Draughts>('dstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.draughtsDue(l, g, seatIds) : null;
    if (!due) { await this.io.storage.delete('draughtsAt'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('draughtsAt');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('draughtsAt', { key: due.key, at });
    return at;
  }

  /** The Draughts clock ran out: play a bot's step, or a step for a person who was too slow. */
  private async playDraughtsDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('draughtsAt');
    if (!at || at.at > Date.now()) return;
    const g = await this.io.storage.get<draughts.Draughts>('dstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.draughtsDue(l, g, seatIds) : null;
    if (g && due && due.key === at.key) {
      const who = this.draughtsMember(l, seatIds, g);
      const next = draughts.play(g, draughts.botStep(g, who?.bot ? DRAUGHTS_LEVEL[who.bot] : 'medium'));
      // A person who let the clock run out: two turns in a row and a bot takes the seat.
      if (due.kind === 'turn' && who) { recordMiss(l, who.id, `${g.turns}`); await this.io.storage.put('lobby', l); }
      await this.io.storage.put('dstate', next);
    }
    await this.io.storage.delete('draughtsAt');
  }

  /** A step from a player. Anything out of turn or against the rules is refused. */
  private async draughtsAct(ws: RoomSocket, l: LobbyData, id: number, msg: Extract<ClientMsg, { t: 'dmove' }>): Promise<void> {
    const g = await this.io.storage.get<draughts.Draughts>('dstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g) throw new LobbyError('started', 'The game has not started.');
    const seat = seatIds.indexOf(id);
    if (seat < 0 || g.winner !== null || g.draw || g.turn !== seat) { this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' }); return; }
    const int = (n: unknown) => (typeof n === 'number' && Number.isInteger(n) ? n : -1);
    let next: draughts.Draughts;
    try { next = draughts.play(g, { from: int(msg.from), to: int(msg.to) }); } catch { this.send(ws, { t: 'error', code: 'bad_request', message: 'That move is not allowed.' }); return; }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.io.storage.put('dstate', next);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /**
   * A player asks to play again. Once every person at the table has asked (bots always agree) a new game starts with the
   * same seats, sides swapped, and it counts as a game of its own against the daily limit.
   */
  private async draughtsRematch(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<draughts.Draughts>('dstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g || (g.winner === null && !g.draw) || !seatIds.includes(id)) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is no finished game to play again.' }); return; }
    const gate = this.io.gate;
    const userId = l.members.find((m) => m.id === id)?.userId;
    if (gate && userId) {
      try {
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: l.game ?? 'monopoly' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    const asked = (await this.io.storage.get<number[]>('drematch')) ?? [];
    if (!asked.includes(id)) asked.push(id);
    const everyone = seatIds.every((sid) => asked.includes(sid) || l.members.find((m) => m.id === sid)?.bot);
    if (everyone) {
      this.metric('room_rematch', { game: 'draughts', players: seatIds.length });
      await this.settle(); // the game that just ended is counted before the next begins
      const users: Record<number, string> = {};
      for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
      await this.io.storage.put({ dstate: draughtsStart(l), seatIds: [...seatIds].reverse(), ledger: newLedger(users) });
      await this.io.storage.delete('drematch');
      await this.io.storage.delete('draughtsAt');
    } else {
      await this.io.storage.put('drematch', asked);
    }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /* ---------- Ayò ---------- */

  private ayoMember(l: LobbyData, seatIds: number[], g: ayo.Ayo): Member | undefined {
    return l.members.find((m) => m.id === seatIds[g.turn]);
  }

  private async ayoTurnNo(): Promise<number> { return (await this.io.storage.get<number>('aturnNo')) ?? 0; }

  /** What the Ayò game is waiting for next: a bot's move, or a person's clock. */
  private ayoDue(l: LobbyData, g: ayo.Ayo, seatIds: number[], turnNo: number): { key: string; ms: number; kind: 'bot' | 'turn' } | null {
    if (g.winner !== null || g.draw) return null;
    const key = `${turnNo}`;
    const who = this.ayoMember(l, seatIds, g);
    if (who?.bot) return { key, ms: this.botStepMs() * AYO_BOT_PAUSE, kind: 'bot' };
    if (who && !who.connected) return null; // away: the 5 minute seat hold applies instead
    return { key, ms: this.io.ayoMoveMs ?? AYO_MOVE_MS, kind: 'turn' };
  }

  private async ayoDeadline(l: LobbyData): Promise<number | null> {
    const g = await this.io.storage.get<ayo.Ayo>('astate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.ayoDue(l, g, seatIds, await this.ayoTurnNo()) : null;
    if (!due) { await this.io.storage.delete('ayoAt'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('ayoAt');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('ayoAt', { key: due.key, at });
    return at;
  }

  private async putAyo(next: ayo.Ayo): Promise<void> {
    await this.io.storage.put({ astate: next, aturnNo: (await this.ayoTurnNo()) + 1 });
  }

  /** The Ayò clock ran out: play a bot's move, or a move for a person who was too slow. */
  private async playAyoDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('ayoAt');
    if (!at || at.at > Date.now()) return;
    const g = await this.io.storage.get<ayo.Ayo>('astate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const turnNo = await this.ayoTurnNo();
    const due = g ? this.ayoDue(l, g, seatIds, turnNo) : null;
    if (g && due && due.key === at.key) {
      const who = this.ayoMember(l, seatIds, g);
      const next = ayo.play(g, ayo.botMove(g, who?.bot ? AYO_LEVEL[who.bot] : 'medium'));
      // A person who let the clock run out: two turns in a row and a bot takes the seat.
      if (due.kind === 'turn' && who) { recordMiss(l, who.id, `${turnNo}`); await this.io.storage.put('lobby', l); }
      await this.putAyo(next);
    }
    await this.io.storage.delete('ayoAt');
  }

  /** A move from a player. Anything out of turn or against the rules is refused. */
  private async ayoAct(ws: RoomSocket, l: LobbyData, id: number, msg: Extract<ClientMsg, { t: 'amove' }>): Promise<void> {
    const g = await this.io.storage.get<ayo.Ayo>('astate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g) throw new LobbyError('started', 'The game has not started.');
    const seat = seatIds.indexOf(id);
    if (seat < 0 || g.winner !== null || g.draw || g.turn !== seat) { this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' }); return; }
    let next: ayo.Ayo;
    try { next = ayo.play(g, msg.pit); } catch { this.send(ws, { t: 'error', code: 'bad_request', message: 'That move is not allowed.' }); return; }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.putAyo(next);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /** Once every person at the table has asked (bots always agree) a new game starts, sides swapped. */
  private async ayoRematch(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<ayo.Ayo>('astate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g || (g.winner === null && !g.draw) || !seatIds.includes(id)) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is no finished game to play again.' }); return; }
    const gate = this.io.gate;
    const userId = l.members.find((m) => m.id === id)?.userId;
    if (gate && userId) {
      try {
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: l.game ?? 'monopoly' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    const asked = (await this.io.storage.get<number[]>('arematch')) ?? [];
    if (!asked.includes(id)) asked.push(id);
    if (seatIds.every((sid) => asked.includes(sid) || l.members.find((m) => m.id === sid)?.bot)) {
      this.metric('room_rematch', { game: 'ayo', players: seatIds.length });
      await this.settle(); // the game that just ended is counted before the next begins
      const users: Record<number, string> = {};
      for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
      await this.io.storage.put({ astate: ayo.newGame(), seatIds: [...seatIds].reverse(), ledger: newLedger(users) });
      await this.io.storage.delete('arematch');
      await this.io.storage.delete('ayoAt');
    } else {
      await this.io.storage.put('arematch', asked);
    }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /* ---------- Tic-tac-toe ---------- */

  private tttMember(l: LobbyData, seatIds: number[], g: tictactoe.TicTacToe): Member | undefined {
    return l.members.find((m) => m.id === seatIds[g.turn]);
  }

  private async tttTurnNo(): Promise<number> { return (await this.io.storage.get<number>('xturnNo')) ?? 0; }

  /** What the Tic-tac-toe game is waiting for next: a bot's move, or a person's clock. */
  private tttDue(l: LobbyData, g: tictactoe.TicTacToe, seatIds: number[], turnNo: number): { key: string; ms: number; kind: 'bot' | 'turn' } | null {
    if (g.winner !== null || g.draw) return null;
    const key = `${turnNo}`;
    const who = this.tttMember(l, seatIds, g);
    if (who?.bot) return { key, ms: this.botStepMs() * TTT_BOT_PAUSE, kind: 'bot' };
    if (who && !who.connected) return null; // away: the 5 minute seat hold applies instead
    return { key, ms: this.io.tttMoveMs ?? TTT_MOVE_MS, kind: 'turn' };
  }

  private async tttDeadline(l: LobbyData): Promise<number | null> {
    const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.tttDue(l, g, seatIds, await this.tttTurnNo()) : null;
    if (!due) { await this.io.storage.delete('xoAt'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('xoAt');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('xoAt', { key: due.key, at });
    return at;
  }

  private async putTtt(next: tictactoe.TicTacToe): Promise<void> {
    await this.io.storage.put({ xstate: next, xturnNo: (await this.tttTurnNo()) + 1 });
  }

  /** The Tic-tac-toe clock ran out: play a bot's move, or a move for a person who was too slow. */
  private async playTttDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('xoAt');
    if (!at || at.at > Date.now()) return;
    const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const turnNo = await this.tttTurnNo();
    const due = g ? this.tttDue(l, g, seatIds, turnNo) : null;
    if (g && due && due.key === at.key) {
      const who = this.tttMember(l, seatIds, g);
      const next = tictactoe.play(g, tictactoe.botMove(g, who?.bot ? TTT_LEVEL[who.bot] : 'medium'));
      // A person who let the clock run out: two turns in a row and a bot takes the seat.
      if (due.kind === 'turn' && who) { recordMiss(l, who.id, `${turnNo}`); await this.io.storage.put('lobby', l); }
      await this.putTtt(next);
    }
    await this.io.storage.delete('xoAt');
  }

  /** A move from a player. Anything out of turn or against the rules is refused. */
  private async tttAct(ws: RoomSocket, l: LobbyData, id: number, msg: Extract<ClientMsg, { t: 'xmove' }>): Promise<void> {
    const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g) throw new LobbyError('started', 'The game has not started.');
    const seat = seatIds.indexOf(id);
    if (seat < 0 || g.winner !== null || g.draw || g.turn !== seat) { this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' }); return; }
    const next = tictactoe.play(g, msg.cell);
    if (next === g) { this.send(ws, { t: 'error', code: 'bad_request', message: 'That move is not allowed.' }); return; }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.putTtt(next);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /** Once every person at the table has asked (bots always agree) a new game starts, sides swapped. */
  private async tttRematch(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g || (g.winner === null && !g.draw) || !seatIds.includes(id)) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is no finished game to play again.' }); return; }
    const gate = this.io.gate;
    const userId = l.members.find((m) => m.id === id)?.userId;
    if (gate && userId) {
      try {
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: l.game ?? 'monopoly' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    const asked = (await this.io.storage.get<number[]>('xrematch')) ?? [];
    if (!asked.includes(id)) asked.push(id);
    if (seatIds.every((sid) => asked.includes(sid) || l.members.find((m) => m.id === sid)?.bot)) {
      this.metric('room_rematch', { game: 'tictactoe', players: seatIds.length });
      await this.settle(); // the game that just ended is counted before the next begins
      const users: Record<number, string> = {};
      for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
      await this.io.storage.put({ xstate: tictactoe.newGame(g.mode), seatIds: [...seatIds].reverse(), ledger: newLedger(users) });
      await this.io.storage.delete('xrematch');
      await this.io.storage.delete('xoAt');
    } else {
      await this.io.storage.put('xrematch', asked);
    }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /* ---------- Snakes and Ladders ---------- */

  private snakesMember(l: LobbyData, seatIds: number[], g: snakes.Snakes): Member | undefined {
    return l.members.find((m) => m.id === seatIds[g.turn]);
  }

  private async snakesTurnNo(): Promise<number> { return (await this.io.storage.get<number>('sturnNo')) ?? 0; }

  /** What the game is waiting for next: a bot's roll, or a person's clock. */
  private snakesDue(l: LobbyData, g: snakes.Snakes, seatIds: number[], turnNo: number): { key: string; ms: number; kind: 'bot' | 'turn' } | null {
    if (g.winner !== null) return null;
    const key = `${turnNo}`;
    const who = this.snakesMember(l, seatIds, g);
    if (who?.bot) return { key, ms: this.botStepMs() * SNAKES_BOT_PAUSE, kind: 'bot' };
    if (who && !who.connected) return null; // away: the seat hold applies instead
    return { key, ms: this.io.snakesMoveMs ?? SNAKES_TURN_MS, kind: 'turn' };
  }

  private async snakesDeadline(l: LobbyData): Promise<number | null> {
    const g = await this.io.storage.get<snakes.Snakes>('sstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.snakesDue(l, g, seatIds, await this.snakesTurnNo()) : null;
    if (!due) { await this.io.storage.delete('snakesAt'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('snakesAt');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('snakesAt', { key: due.key, at });
    return at;
  }

  private async putSnakes(next: snakes.Snakes): Promise<void> {
    await this.io.storage.put({ sstate: next, sturnNo: (await this.snakesTurnNo()) + 1 });
  }

  /** The clock ran out: a bot rolls, or the room rolls for a person who was too slow. */
  private async playSnakesDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('snakesAt');
    if (!at || at.at > Date.now()) return;
    const g = await this.io.storage.get<snakes.Snakes>('sstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const turnNo = await this.snakesTurnNo();
    const due = g ? this.snakesDue(l, g, seatIds, turnNo) : null;
    if (g && due && due.key === at.key) {
      const who = this.snakesMember(l, seatIds, g);
      if (due.kind === 'turn' && who) { recordMiss(l, who.id, `${turnNo}`); await this.io.storage.put('lobby', l); }
      await this.putSnakes(snakes.roll(g));
    }
    await this.io.storage.delete('snakesAt');
  }

  /** A roll from a player. Out of turn it is refused. */
  private async snakesAct(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<snakes.Snakes>('sstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g) throw new LobbyError('started', 'The game has not started.');
    const seat = seatIds.indexOf(id);
    if (seat < 0 || g.winner !== null || g.turn !== seat) { this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' }); return; }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.putSnakes(snakes.roll(g));
    await this.schedule(l);
    await this.broadcast(l);
  }

  /** Once every person still in the game has asked (bots always agree) a new game starts at the same table. */
  private async snakesRematch(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<snakes.Snakes>('sstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g || g.winner === null || !seatIds.includes(id) || g.out?.[seatIds.indexOf(id)]) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is no finished game to play again.' }); return; }
    const gate = this.io.gate;
    const userId = l.members.find((m) => m.id === id)?.userId;
    if (gate && userId) {
      try {
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: l.game ?? 'monopoly' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    const asked = (await this.io.storage.get<number[]>('srematch')) ?? [];
    if (!asked.includes(id)) asked.push(id);
    const stay = seatIds.filter((_, i) => !g.out?.[i]);
    if (stay.length < 2) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is nobody left to play against.' }); return; }
    if (stay.every((sid) => asked.includes(sid) || l.members.find((m) => m.id === sid)?.bot)) {
      this.metric('room_rematch', { game: 'snakes', players: stay.length });
      await this.settle();
      const users: Record<number, string> = {};
      for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      // Whoever left is not at the next table: it is played by the people who stayed, in the same order.
      await this.io.storage.put({ sstate: snakes.newGame(stay.length, seed), seatIds: stay, ledger: newLedger(users) });
      await this.io.storage.delete('srematch');
      await this.io.storage.delete('snakesAt');
    } else {
      await this.io.storage.put('srematch', asked);
    }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /* ---------- Whot! ---------- */

  /** The room member who plays the seat whose turn it is. */
  private whotMember(l: LobbyData, seatIds: number[], g: whot.Whot): Member | undefined {
    return l.members.find((m) => m.id === seatIds[g.turn]);
  }

  /** What the Whot! game is waiting for next: a bot's move, or a person's clock. */
  private whotDue(l: LobbyData, g: whot.Whot, seatIds: number[]): { key: string; ms: number; kind: 'bot' | 'turn' | 'round' } | null {
    if (g.winner !== null) return null;
    // A knockout round has ended: the next is dealt after a pause, whoever is at the table (nobody has to tap).
    if (g.roundEnd) return { key: `round:${g.round ?? 1}`, ms: this.io.whotRoundMs ?? WHOT_ROUND_MS, kind: 'round' };
    // Names this exact moment: it changes with every card played or picked, so a reschedule for another reason does not restart the clock.
    const key = `${g.turn}:${g.pick}:${g.market.length}:${g.pile.length}:${g.hands.map((h) => h.length).join('.')}`;
    const who = this.whotMember(l, seatIds, g);
    if (who?.bot) return { key, ms: Math.round(this.botStepMs() * WHOT_BOT_PAUSE), kind: 'bot' };
    if (who && !who.connected) return null; // away: the 5 minute seat hold applies instead
    return { key, ms: this.io.whotMoveMs ?? WHOT_TURN_MS, kind: 'turn' };
  }

  private async whotDeadline(l: LobbyData): Promise<number | null> {
    const g = await this.io.storage.get<whot.Whot>('wstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.whotDue(l, g, seatIds) : null;
    if (!due) { await this.io.storage.delete('whotAt'); return null; }
    const cur = await this.io.storage.get<{ key: string; at: number }>('whotAt');
    if (cur?.key === due.key) return cur.at;
    const at = Date.now() + due.ms;
    await this.io.storage.put('whotAt', { key: due.key, at });
    return at;
  }

  /** The Whot! clock ran out: play a bot's move, or a move for a person who was too slow. */
  private async playWhotDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<{ key: string; at: number }>('whotAt');
    if (!at || at.at > Date.now()) return;
    const g = await this.io.storage.get<whot.Whot>('wstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const due = g ? this.whotDue(l, g, seatIds) : null;
    if (g && due && due.key === at.key && due.kind === 'round') {
      await this.io.storage.put('wstate', whot.nextRound(g));
    } else if (g && due && due.key === at.key) {
      const who = this.whotMember(l, seatIds, g);
      const next = whot.reduce(g, whot.botPick(g, who?.bot ?? 'balanced'));
      // A person who let the clock run out: two turns in a row and a bot takes the seat.
      if (due.kind === 'turn' && who) { recordMiss(l, who.id, due.key); await this.io.storage.put('lobby', l); }
      await this.io.storage.put('wstate', next);
    }
    await this.io.storage.delete('whotAt');
  }

  /** A card or a pick from a player. Anything out of turn or against the rules is refused. */
  private async whotAct(ws: RoomSocket, l: LobbyData, id: number, msg: Extract<ClientMsg, { t: 'wplay' | 'wdraw' }>): Promise<void> {
    const g = await this.io.storage.get<whot.Whot>('wstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g) throw new LobbyError('started', 'The game has not started.');
    const seat = seatIds.indexOf(id);
    if (seat < 0 || g.winner !== null || g.turn !== seat) { this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' }); return; }
    let next: whot.Whot;
    try {
      if (msg.t === 'wdraw') next = whot.draw(g);
      else {
        const want = whot.SHAPES.find((s) => s === msg.want);
        next = whot.play(g, typeof msg.card === 'number' && Number.isInteger(msg.card) ? msg.card : -1, want);
      }
    } catch { this.send(ws, { t: 'error', code: 'bad_request', message: 'That move is not allowed.' }); return; }
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.io.storage.put('wstate', next);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /**
   * A player asks to play again. Once every person at the table has asked (bots always agree) a new game starts with the
   * same seats, the first seat passed on, and it counts as a game of its own against the daily limit.
   */
  private async whotRematch(ws: RoomSocket, l: LobbyData, id: number): Promise<void> {
    const g = await this.io.storage.get<whot.Whot>('wstate');
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (!g || g.winner === null || !seatIds.includes(id)) { this.send(ws, { t: 'error', code: 'bad_request', message: 'There is no finished game to play again.' }); return; }
    const gate = this.io.gate;
    const userId = l.members.find((m) => m.id === id)?.userId;
    if (gate && userId) {
      try {
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: l.game ?? 'monopoly' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    const asked = (await this.io.storage.get<number[]>('wrematch')) ?? [];
    if (!asked.includes(id)) asked.push(id);
    await this.io.storage.put('wrematch', asked);
    await this.startWhotRematch(l, seatIds);
    recordActivity(l, id);
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /**
   * Starts the rematch when every person at the table has asked. A bot, or a player who is offline, does not hold it up:
   * an offline player's seat goes to a bot for the new game (they can take it back when they return).
   */
  private async startWhotRematch(l: LobbyData, seatIds: number[]): Promise<void> {
    const asked = (await this.io.storage.get<number[]>('wrematch')) ?? [];
    const member = (sid: number) => l.members.find((m) => m.id === sid);
    const ready = seatIds.every((sid) => asked.includes(sid) || member(sid)?.bot || !member(sid)?.connected);
    if (!ready || asked.length === 0) return;
    this.metric('room_rematch', { game: 'whot', players: seatIds.length });
    await this.settle(); // the game that just ended is counted before the next begins
    const users: Record<number, string> = {};
    for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
    for (const sid of seatIds) { const m = member(sid); if (m && !m.bot && !m.connected) m.bot = 'balanced'; }
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    const before = await this.io.storage.get<whot.Whot>('wstate');
    await this.io.storage.put({ wstate: whot.newGame(seatIds.length, seed, whot.cleanRules(before?.rules)), seatIds: [...seatIds.slice(1), seatIds[0]!], ledger: newLedger(users) });
    await this.io.storage.delete('wrematch');
    await this.io.storage.delete('whotAt');
  }

  /** One alarm: the next seat hold or game clock to run out, or (with nobody connected) the end of the idle time. */
  private async schedule(l: LobbyData, closing?: RoomSocket): Promise<void> {
    const open = this.io.sockets().filter((s) => s !== closing).length;
    const last = (await this.io.storage.get<number>('lastActive')) ?? Date.now();
    const d = earliest(nextDeadline(l), open === 0 ? last + this.idleMs() : null, await this.gameDeadline(), await this.botDeadline(l), await this.ludoDeadline(l), await this.draughtsDeadline(l), await this.whotDeadline(l), await this.ayoDeadline(l), await this.tttDeadline(l), await this.snakesDeadline(l), (await this.io.storage.get<number>('matchAt')) ?? null);
    if (d === null) await this.io.storage.deleteAlarm(); else await this.io.storage.setAlarm(Math.max(d, Date.now() + 1));
  }

  async alarm(): Promise<void> {
    const last = (await this.io.storage.get<number>('lastActive')) ?? 0;
    if (this.io.sockets().length === 0 && last + this.idleMs() <= Date.now()) {
      await this.settle(); // a game everyone walked away from still counts for the people who played it
      await this.io.storage.deleteAll(); // the code is free again
      if (this.code) { try { await this.io.registry.remove(this.code); } catch { /* best effort */ } }
      return;
    }
    const l = await this.lobby();
    if (expire(l, Date.now()).length) await this.io.storage.put('lobby', l); // seats handed to bots move on their own alarms
    await this.playDue(l);
    await this.playBotStep(l);
    await this.playLudoDue(l);
    await this.playDraughtsDue(l);
    await this.playWhotDue(l);
    await this.playAyoDue(l);
    await this.playTttDue(l);
    await this.playSnakesDue(l);
    await this.playMatchDue(l);
    await this.schedule(l);
    await this.broadcast(l);
  }

  /** The game clock ran out: play the default for the player who was too slow, unless the game has moved on. */
  private async playDue(l: LobbyData): Promise<void> {
    const due = await this.io.storage.get<{ key: string; at: number }>('due');
    if (!due || due.at > Date.now()) return;
    const state = await this.io.storage.get<GameState>('state');
    const d = state ? dueAction(state) : null;
    if (state && d && d.key === due.key) {
      let next = state;
      try { next = reduce(state, d.action); } catch { /* nothing legal to play: the clock simply restarts */ }
      if (d.key.startsWith('turn:')) {
        // The player let their own move clock run out. Two turns in a row and a bot takes the seat.
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const id = seatIds[state.turn];
        if (id !== undefined && recordMiss(l, id, `${state.round}:${state.turn}`)) {
          next = clone(next); next.log.push(`${state.players[state.turn]!.name} missed ${MISSED_TURNS_LIMIT} turns, so a bot is playing`);
        }
        await this.io.storage.put('lobby', l);
      }
      await this.io.storage.put('state', next);
    }
    await this.io.storage.delete('due');
  }

  /** Keep the public room list in step with this lobby. Best effort: the game never waits on the list. */
  private async syncRegistry(l: LobbyData): Promise<void> {
    if (!this.code || (!l.public && !(await this.io.storage.get('listed')))) return;
    try {
      const entry = listing(l, this.code);
      if (entry) { await this.io.registry.upsert(entry); await this.io.storage.put('listed', true); }
      else { await this.io.registry.remove(this.code); await this.io.storage.delete('listed'); }
    } catch { /* the list is a convenience */ }
  }

  private async broadcast(l: LobbyData): Promise<void> {
    await this.broadcastState(l);
    // After the state, never before: a client must not pair a new game's id with the last game's result.
    const gid = l.started ? (await this.io.storage.get<Ledger>('ledger'))?.gid : undefined;
    if (gid) this.everyone({ t: 'gid', id: gid });
  }

  private async broadcastState(l: LobbyData): Promise<void> {
    await this.syncRegistry(l);
    if (!l.started) { this.everyone({ t: 'lobby', lobby: toPublic(l, this.code) }); return; }
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    if (l.game === 'ludo') {
      const g = await this.io.storage.get<ludo.Ludo>('lstate');
      if (!g) return;
      const asked = (await this.io.storage.get<number[]>('lrematch')) ?? [];
      this.everyone({ t: 'lstate', g, seats: this.seatsOf(l, seatIds), hostId: l.hostId, ...(asked.length ? { rematch: asked } : {}) });
      if (g.winner !== null) await this.settle();
      return;
    }
    if (l.game === 'draughts') {
      const g = await this.io.storage.get<draughts.Draughts>('dstate');
      if (!g) return;
      const asked = (await this.io.storage.get<number[]>('drematch')) ?? [];
      this.everyone({ t: 'dstate', g, seats: this.seatsOf(l, seatIds), hostId: l.hostId, ...(asked.length ? { rematch: asked } : {}) });
      if (g.winner !== null || g.draw) { await this.settle(); await this.checkMatch(l); }
      return;
    }
    if (l.game === 'snakes') {
      const g = await this.io.storage.get<snakes.Snakes>('sstate');
      if (!g) return;
      const asked = (await this.io.storage.get<number[]>('srematch')) ?? [];
      this.everyone({ t: 'sstate', g, seats: this.seatsOf(l, seatIds), hostId: l.hostId, ...(asked.length ? { rematch: asked } : {}) });
      if (g.winner !== null) await this.settle();
      return;
    }
    if (l.game === 'ayo') {
      const g = await this.io.storage.get<ayo.Ayo>('astate');
      if (!g) return;
      const asked = (await this.io.storage.get<number[]>('arematch')) ?? [];
      this.everyone({ t: 'astate', g, seats: this.seatsOf(l, seatIds), hostId: l.hostId, ...(asked.length ? { rematch: asked } : {}) });
      if (g.winner !== null || g.draw) await this.settle();
      return;
    }
    if (l.game === 'tictactoe') {
      const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate');
      if (!g) return;
      const asked = (await this.io.storage.get<number[]>('xrematch')) ?? [];
      this.everyone({ t: 'xstate', g, seats: this.seatsOf(l, seatIds), hostId: l.hostId, ...(asked.length ? { rematch: asked } : {}) });
      if (g.winner !== null || g.draw) await this.settle();
      return;
    }
    if (l.game === 'whot') {
      const g = await this.io.storage.get<whot.Whot>('wstate');
      if (!g) return;
      const asked = (await this.io.storage.get<number[]>('wrematch')) ?? [];
      const seats = this.seatsOf(l, seatIds);
      // Each player gets their own view: their cards, and only the number of cards everyone else holds.
      for (const ws of this.io.sockets()) {
        const id = this.idOf(ws);
        this.send(ws, { t: 'wstate', v: whot.viewFor(g, id === null ? -1 : seatIds.indexOf(id)), seats, hostId: l.hostId, ...(asked.length ? { rematch: asked } : {}) });
      }
      if (g.winner !== null) { await this.settle(); await this.checkMatch(l); }
      return;
    }
    const state = await this.io.storage.get<GameState>('state');
    if (!state) return;
    // Data saver sockets get the newest log lines only (built once, shared by every saver socket).
    const seats = this.seatsOf(l, seatIds);
    const full = JSON.stringify({ t: 'state', state, seats, hostId: l.hostId } satisfies ServerMsg);
    let slim: string | undefined;
    for (const ws of this.io.sockets()) {
      const saver = (ws.attachment())?.saver === true;
      try { ws.send(saver ? (slim ??= JSON.stringify({ t: 'state', ...slimState(state), seats, hostId: l.hostId } satisfies ServerMsg)) : full); } catch { /* socket already gone */ }
    }
    if (state.phase === 'over') await this.settle(); // after everyone has seen the result
  }

  async message(ws: RoomSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > MAX_MESSAGE) return;
    let msg: ClientMsg;
    try { msg = JSON.parse(raw) as ClientMsg; } catch { return; }
    await this.touch();
    try {
      if (msg.t === 'hello') { await this.hello(ws, msg); return; }
      const id = this.idOf(ws);
      if (id === null) { this.send(ws, { t: 'error', code: 'bad_request', message: 'Say hello first.' }); return; }
      const l = await this.lobby();
      // The tournament decides what is played and when.
      if (['start', 'setup', 'xmode', 'dmode', 'drules', 'wrules', 'rematch'].includes(msg.t) && (await this.match())) return;

      if (msg.t === 'leave') {
        if (l.started) return;
        const newHost = disconnect(l, id, Date.now(), true);
        await this.io.storage.put('lobby', l);
        await this.schedule(l);
        if (newHost) this.everyone({ t: 'host', id: newHost.id, name: newHost.name });
        await this.broadcast(l);
      } else if (msg.t === 'setup') {
        setSetup(l, id, msg.setup);
        await this.io.storage.put('lobby', l);
        await this.broadcast(l);
      } else if (msg.t === 'xmode') {
        setTicTacToeMode(l, id, msg.mode);
        await this.io.storage.put('lobby', l);
        await this.broadcast(l);
      } else if (msg.t === 'dmode') {
        setDraughtsMode(l, id, msg.mode);
        await this.io.storage.put('lobby', l);
        await this.broadcast(l);
      } else if (msg.t === 'drules') {
        setDraughtsRules(l, id, msg.rules);
        await this.io.storage.put('lobby', l);
        await this.broadcast(l);
      } else if (msg.t === 'wrules') {
        setWhotRules(l, id, msg.rules);
        await this.io.storage.put('lobby', l);
        await this.broadcast(l);
      } else if (msg.t === 'ready') {
        setReady(l, id, msg.ready === true);
        await this.io.storage.put('lobby', l);
        await this.broadcast(l);
      } else if (msg.t === 'start') {
        assertCanStart(l, id);
        // Players who stayed for another game took their seat before the last one counted: check the limit again.
        if (await this.overLimit(ws, l)) return;
        // The server picks the seed, so clients can't influence dice.
        const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
        this.metric('room_start', { game: l.game ?? 'monopoly', players: l.members.length });
        if (l.game === 'ludo') {
          l.started = true;
          const users: Record<number, string> = {};
          for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
          await this.io.storage.put({ lobby: l, lstate: ludo.newGame(l.members.length, seed, l.setup?.mode ?? (msg.mode && ludo.MODES.includes(msg.mode) ? msg.mode : 'naija')), seatIds: l.members.map((m) => m.id), ledger: newLedger(users) });
          await this.schedule(l);
          await this.broadcast(l);
          return;
        }
        if (l.game === 'draughts') {
          l.started = true;
          const users: Record<number, string> = {};
          for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
          // The server's seed also decides who plays Green and moves first, so it is not always the host.
          const ids = l.members.map((m) => m.id);
          await this.io.storage.put({ lobby: l, dstate: draughtsStart(l), seatIds: seed % 2 === 0 ? ids : [...ids].reverse(), ledger: newLedger(users) });
          await this.schedule(l);
          await this.broadcast(l);
          return;
        }
        if (l.game === 'snakes') {
          l.started = true;
          const users: Record<number, string> = {};
          for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
          await this.io.storage.put({ lobby: l, sstate: snakes.newGame(l.members.length, seed), seatIds: l.members.map((m) => m.id), ledger: newLedger(users) });
          await this.schedule(l);
          await this.broadcast(l);
          return;
        }
        if (l.game === 'ayo') {
          l.started = true;
          const users: Record<number, string> = {};
          for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
          // The server's seed decides who moves first, so it is not always the host.
          const ids = l.members.map((m) => m.id);
          await this.io.storage.put({ lobby: l, astate: ayo.newGame(), seatIds: seed % 2 === 0 ? ids : [...ids].reverse(), ledger: newLedger(users) });
          await this.schedule(l);
          await this.broadcast(l);
          return;
        }
        if (l.game === 'tictactoe') {
          l.started = true;
          const users: Record<number, string> = {};
          for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
          // The server's seed decides who moves first, so it is not always the host.
          const ids = l.members.map((m) => m.id);
          await this.io.storage.put({ lobby: l, xstate: tictactoe.newGame(tictactoe.cleanMode(l.tictactoe)), seatIds: seed % 2 === 0 ? ids : [...ids].reverse(), ledger: newLedger(users) });
          await this.schedule(l);
          await this.broadcast(l);
          return;
        }
        if (l.game === 'whot') {
          l.started = true;
          const users: Record<number, string> = {};
          for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
          await this.io.storage.put({ lobby: l, wstate: whot.newGame(l.members.length, seed, whot.cleanRules(l.whot ?? msg.whot)), seatIds: l.members.map((m) => m.id), ledger: newLedger(users) });
          await this.schedule(l);
          await this.broadcast(l);
          return;
        }
        const state = createGame(l.members.map((m) => m.name), seed, cleanOptions(l.setup ?? msg.options));
        l.started = true;
        // Who counts a finished game: the signed-in people at the table now (bots that take over later are not on this list).
        const users: Record<number, string> = {};
        for (const m of l.members) if (m.userId && !m.bot) users[m.id] = m.userId;
        await this.io.storage.put({ lobby: l, state, seatIds: l.members.map((m) => m.id), ledger: newLedger(users) });
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'act') {
        const state = await this.io.storage.get<GameState>('state');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        if (!state) throw new LobbyError('started', 'The game has not started.');
        const seat = seatIds.indexOf(id);
        const action = msg.action as Action;
        if (seat < 0 || !action || typeof action.type !== 'string' || !canAct(state, seat, action)) {
          this.send(ws, { t: 'error', code: 'not_your_turn', message: 'Not your turn' });
          return;
        }
        recordActivity(l, id);
        await this.io.storage.put('lobby', l);
        await this.io.storage.put('state', reduce(state, action));
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'lroll' || msg.t === 'lmove' || msg.t === 'lsum') {
        if (l.game !== 'ludo') throw new Error('This is not a Ludo room.');
        await this.ludoAct(ws, l, id, msg);
      } else if (msg.t === 'dmove') {
        if (l.game !== 'draughts') throw new Error('This is not a Draughts room.');
        await this.draughtsAct(ws, l, id, msg);
      } else if (msg.t === 'wplay' || msg.t === 'wdraw') {
        if (l.game !== 'whot') throw new Error('This is not a Whot! room.');
        await this.whotAct(ws, l, id, msg);
      } else if (msg.t === 'sroll') {
        if (l.game !== 'snakes') throw new Error('This is not a Snakes and Ladders room.');
        await this.snakesAct(ws, l, id);
      } else if (msg.t === 'rematch' && l.game === 'snakes') {
        await this.snakesRematch(ws, l, id);
      } else if (msg.t === 'resign' && l.game === 'snakes') {
        const g = await this.io.storage.get<snakes.Snakes>('sstate');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const seat = seatIds.indexOf(id);
        if (!g || seat < 0) throw new LobbyError('started', 'The game has not started.');
        await this.putSnakes(snakes.resign(g, seat));
        await this.settle([id]);
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'amove') {
        if (l.game !== 'ayo') throw new Error('This is not an Ayò room.');
        await this.ayoAct(ws, l, id, msg);
      } else if (msg.t === 'rematch' && l.game === 'ayo') {
        await this.ayoRematch(ws, l, id);
      } else if (msg.t === 'resign' && l.game === 'ayo') {
        const g = await this.io.storage.get<ayo.Ayo>('astate');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const seat = seatIds.indexOf(id);
        if (!g || seat < 0) throw new LobbyError('started', 'The game has not started.');
        await this.io.storage.put('astate', ayo.resign(g, seat as ayo.Side));
        await this.settle([id]);
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'xmove') {
        if (l.game !== 'tictactoe') throw new Error('This is not a Tic-tac-toe room.');
        await this.tttAct(ws, l, id, msg);
      } else if (msg.t === 'rematch' && l.game === 'tictactoe') {
        await this.tttRematch(ws, l, id);
      } else if (msg.t === 'resign' && l.game === 'tictactoe') {
        const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const seat = seatIds.indexOf(id);
        if (!g || seat < 0) throw new LobbyError('started', 'The game has not started.');
        await this.io.storage.put('xstate', tictactoe.resign(g, seat as tictactoe.Side));
        await this.settle([id]);
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'rematch' && l.game === 'ludo') {
        await this.ludoRematch(ws, l, id);
      } else if (msg.t === 'rematch' && l.game === 'whot') {
        await this.whotRematch(ws, l, id);
      } else if (msg.t === 'resign' && l.game === 'whot') {
        const g = await this.io.storage.get<whot.Whot>('wstate');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const seat = seatIds.indexOf(id);
        if (!g || seat < 0) throw new LobbyError('started', 'The game has not started.');
        await this.io.storage.put('wstate', whot.resign(g, seat));
        await this.settle([id]);
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'rematch' && l.game === 'draughts') {
        await this.draughtsRematch(ws, l, id);
      } else if (msg.t === 'resign' && l.game === 'draughts') {
        const g = await this.io.storage.get<draughts.Draughts>('dstate');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const seat = seatIds.indexOf(id);
        if (!g || seat < 0) throw new LobbyError('started', 'The game has not started.');
        await this.io.storage.put('dstate', draughts.resign(g, seat as draughts.Side));
        await this.settle([id]);
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'resign' && l.game === 'ludo') {
        const g = await this.io.storage.get<ludo.Ludo>('lstate');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const hand = this.ludoHandOf(seatIds, id);
        if (!g || hand < 0) throw new LobbyError('started', 'The game has not started.');
        const next = ludo.resignPlayer(g, hand);
        await this.putLudo(g, next);
        await this.settle([id]);
        // The i-th seat holds the i-th hand, so the seat of whoever gave up goes with their hand.
        if (next !== g) await this.io.storage.put('seatIds', seatIds.filter((_, i) => i !== hand));
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'resign') {
        const state = await this.io.storage.get<GameState>('state');
        const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
        const seat = seatIds.indexOf(id);
        if (!state || seat < 0) throw new LobbyError('started', 'The game has not started.');
        await this.io.storage.put('state', resign(state, seat));
        await this.settle([id]); // leaving a game that has started counts as finishing it
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'chat') {
        const me = l.members.find((m) => m.id === id);
        if (!l.started || !me) throw new LobbyError('started', 'The game has not started.');
        if (!isQuickChat(msg.q)) throw new Error('Pick one of the quick replies.');
        const now = Date.now();
        if (now - (this.lastChat.get(id) ?? 0) < CHAT_GAP_MS) throw new Error('Slow down a little.');
        this.lastChat.set(id, now);
        const chat: ChatMsg = { from: id, name: me.name, q: msg.q, at: now };
        const kept = ((await this.io.storage.get<ChatMsg[]>('chat')) ?? []).concat(chat).slice(-CHAT_KEEP);
        await this.io.storage.put('chat', kept);
        this.everyone({ t: 'chat', msg: chat });
      } else if (msg.t === 'back') {
        takeBack(l, id);
        await this.io.storage.put('lobby', l);
        await this.schedule(l);
        await this.broadcast(l);
      } else if (msg.t === 'bot') {
        takeover(l, id, msg.id);
        await this.io.storage.put('lobby', l);
        await this.schedule(l);
        await this.broadcast(l);
      }
    } catch (e) {
      const code = e instanceof LobbyError ? e.code : 'bad_request';
      this.send(ws, { t: 'error', code, message: e instanceof Error ? e.message : 'error' });
    }
  }

  private match = () => this.io.storage.get<MatchConfig>('match');

  /** After the host restarted from a saved room: nobody is connected any more, so each seat is held for its player as if they had just dropped. */
  async resumeAfterRestart(): Promise<void> {
    const l = await this.lobby();
    const now = Date.now();
    for (const m of l.members) if (m.connected) { m.connected = false; m.offlineSince = now; }
    await this.io.storage.put('lobby', l);
    await this.schedule(l);
  }

  /** Makes this room a tournament match: only its players may sit, and games start by themselves. */
  async setMatch(match: MatchConfig): Promise<void> {
    if (await this.match()) return;
    await this.io.storage.put({ match, lobby: { ...emptyLobby(), game: match.game, draughts: match.mode } satisfies LobbyData });
    await this.touch();
  }

  private async startMatchGame(l: LobbyData, match: MatchConfig): Promise<void> {
    const games = (await this.io.storage.get<number>('games')) ?? 0;
    const ids = match.players.map((p) => l.members.find((m) => m.userId === p.userId)!.id);
    const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
    // A table of up to four sits in random order; a two-player match swaps who moves first every game.
    const seatIds = match.format === 'table' ? ids.map((id, i) => [id, (seed >>> (i * 3)) & 7] as const).sort((a, b) => a[1] - b[1] || a[0] - b[0]).map(([id]) => id)
      : games % 2 === 0 ? ids : [...ids].reverse();
    l.started = true;
    // Tournament games do not count against the daily limit, so the ledger stays empty.
    await this.io.storage.put({ lobby: l, seatIds, ledger: newLedger({}), games: games + 1, sent: false,
      ...(match.game === 'whot' ? { wstate: whot.newGame(match.players.length, seed, whot.cleanRules(undefined)) } : { dstate: draughtsStart(l) }) });
  }

  /** Sends a finished game to the tournament once, and lines up the next game if the match goes on. */
  private async checkMatch(l: LobbyData): Promise<void> {
    const match = await this.match();
    if (!match || !this.io.report || (await this.io.storage.get<boolean>('sent'))) return;
    const d = match.game === 'draughts' ? await this.io.storage.get<draughts.Draughts>('dstate') : undefined;
    const g = d ?? (await this.io.storage.get<whot.Whot>('wstate'));
    if (!g || (g.winner === null && !d?.draw)) return;
    const seatIds = (await this.io.storage.get<number[]>('seatIds')) ?? [];
    const seat = (i: number) => l.members.find((m) => m.id === seatIds[i])!;
    if (match.format === 'table') {
      // Best first by `whot.standings`; a bot holding an absent player's seat goes below everyone who stayed.
      const order = whot.standings(g as whot.Whot);
      const ranked = [...order.filter((i) => !seat(i).bot), ...order.filter((i) => seat(i).bot)].map((i) => seat(i).userId!);
      try {
        await this.io.report(match, { type: 'ranking', order: ranked });
        await this.io.storage.put('sent', true);
      } catch { await this.io.storage.put('matchAt', Date.now() + NEXT_GAME_MS); }
      await this.schedule(l);
      return;
    }
    let w = g.winner;
    // A bot holding an absent player's seat cannot win the match for them.
    if (w !== null && seat(w).bot && !seat(1 - w).bot) w = 1 - w;
    const lead = d ? draughts.count(d, 0) - draughts.count(d, 1) : 0;
    try {
      const { over } = await this.io.report(match, { type: 'result', winner: w === null ? null : seat(w).userId!, tiebreak: lead === 0 ? null : seat(lead > 0 ? 0 : 1).userId! });
      await this.io.storage.put('sent', true);
      if (!over) await this.io.storage.put('matchAt', Date.now() + NEXT_GAME_MS);
    } catch { await this.io.storage.put('matchAt', Date.now() + NEXT_GAME_MS); }
    await this.schedule(l);
  }

  /** The pause is over: start the next game, or let the broadcast that follows retry an unsent result. */
  private async playMatchDue(l: LobbyData): Promise<void> {
    const at = await this.io.storage.get<number>('matchAt');
    if (at === undefined || at > Date.now()) return;
    await this.io.storage.delete('matchAt');
    const match = await this.match();
    if (match && (await this.io.storage.get<boolean>('sent'))) await this.startMatchGame(l, match);
  }

  private async hello(ws: RoomSocket, msg: Extract<ClientMsg, { t: 'hello' }>): Promise<void> {
    if (this.idOf(ws) !== null) return;
    const l = await this.lobby();
    // A room only exists once someone has made it; an empty, unknown code is "not found".
    const match = await this.match();
    if (!match && l.members.length === 0 && msg.create !== true) {
      this.send(ws, { t: 'error', code: 'not_found', message: 'We could not find that room.' });
      return;
    }
    // A new seat is held to the daily limit; coming back to a seat you already have never is.
    const reconnecting = typeof msg.token === 'string' && l.members.some((x) => x.token === msg.token);
    let userId: string | null = null;
    const gate = this.io.gate;
    if (match && !reconnecting) {
      try { userId = (await gate?.identify(typeof msg.auth === 'string' ? msg.auth : undefined)) ?? null; } catch { /* refused below */ }
      const player = match.players.find((p) => p.userId === userId);
      if (!player) { this.send(ws, { t: 'error', code: 'sign_in', message: 'Sign in as one of the players in this match.' }); return; }
      // The same account on a new device takes its own seat back.
      msg = { ...msg, name: player.name, token: l.members.find((m) => m.userId === userId)?.token };
    } else if (gate && !reconnecting) {
      try {
        userId = await gate.identify(typeof msg.auth === 'string' ? msg.auth : undefined);
        if (!userId && gate.requireSignIn) { this.send(ws, { t: 'error', code: 'sign_in', message: 'Sign in to play online.' }); return; }
        const v = await gate.check(userId);
        if (!v.ok) { this.send(ws, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit: v.limit, game: l.game ?? 'monopoly' }); return; }
      } catch { /* the limit is a convenience: if the account service is down, play goes on */ }
    }
    // A game that has been won no longer holds the room: someone coming back (or a friend) opens the lobby again.
    if (!match && l.started && !reconnecting && l.members.filter((m) => m.connected).length < maxOf(l) && await this.gameOver(l)) await this.reopen(l);
    let member: Member;
    let joined: boolean;
    try { const j = join(l, msg, crypto.randomUUID()); member = j.member; joined = !j.reconnected; } catch (e) {
      if (e instanceof LobbyError) { this.send(ws, { t: 'error', code: e.code, message: e.message }); return; }
      throw e;
    }
    if (joined && userId) member.userId = userId;
    if (l.members.length === 1 && msg.create === true) { l.public = msg.public === true; l.game = msg.game === 'ludo' ? 'ludo' : msg.game === 'draughts' ? 'draughts' : msg.game === 'whot' ? 'whot' : msg.game === 'ayo' ? 'ayo' : msg.game === 'snakes' ? 'snakes' : msg.game === 'tictactoe' ? 'tictactoe' : 'monopoly'; } // the room maker decides
    ws.attach({ id: member.id, saver: msg.saver === true });
    await this.io.storage.put('lobby', l);
    if (match && !l.started && member.userId) {
      // If the tournament cannot be reached the player is still seated; joining again retries.
      try {
        await this.io.report?.(match, { type: 'arrive', userId: member.userId });
        if (l.members.filter((m) => m.connected).length === match.players.length) {
          await this.io.report?.(match, { type: 'begin' });
          await this.startMatchGame(l, match);
        }
      } catch { /* try again on the next join */ }
    }
    await this.schedule(l);
    this.send(ws, { t: 'welcome', id: member.id, token: member.token });
    if (joined) this.metric('room_join', { game: l.game ?? 'monopoly', players: l.members.length });
    if (l.started) this.send(ws, { t: 'chats', list: (await this.io.storage.get<ChatMsg[]>('chat')) ?? [] });
    await this.broadcast(l);
  }

  /** True when a signed-in player here has no games left today. They are told, and the game does not start. */
  private async overLimit(starter: RoomSocket, l: LobbyData): Promise<boolean> {
    const gate = this.io.gate;
    if (!gate) return false;
    const over: { m: Member; limit: LimitInfo }[] = [];
    for (const m of l.members) {
      if (!m.userId) continue;
      try { const v = await gate.check(m.userId); if (!v.ok) over.push({ m, limit: v.limit }); } catch { /* account service down: play goes on */ }
    }
    if (!over.length) return false;
    for (const { m } of over) if (m.id !== l.hostId) m.ready = false;
    await this.io.storage.put('lobby', l);
    await this.broadcast(l);
    // After the broadcast, which clears old messages on the phone.
    for (const { m, limit } of over) for (const s of this.io.sockets()) if (this.idOf(s) === m.id) this.send(s, { t: 'error', code: 'limit', message: 'You have finished your free online games for today.', limit });
    if (!over.some(({ m }) => m.id === l.hostId)) this.send(starter, { t: 'error', code: 'not_ready', message: `${over[0]!.m.name} has no free games left today.` });
    return true;
  }

  private async gameOver(l: LobbyData): Promise<boolean> {
    if (l.game === 'ludo') { const g = await this.io.storage.get<ludo.Ludo>('lstate'); return !!g && g.winner !== null; }
    if (l.game === 'draughts') { const g = await this.io.storage.get<draughts.Draughts>('dstate'); return !!g && (g.winner !== null || g.draw); }
    if (l.game === 'snakes') { const g = await this.io.storage.get<snakes.Snakes>('sstate'); return !!g && g.winner !== null; }
    if (l.game === 'ayo') { const g = await this.io.storage.get<ayo.Ayo>('astate'); return !!g && (g.winner !== null || g.draw); }
    if (l.game === 'tictactoe') { const g = await this.io.storage.get<tictactoe.TicTacToe>('xstate'); return !!g && (g.winner !== null || g.draw); }
    if (l.game === 'whot') { const g = await this.io.storage.get<whot.Whot>('wstate'); return !!g && g.winner !== null; }
    return (await this.io.storage.get<GameState>('state'))?.phase === 'over';
  }

  /** Back to the lobby after a finished game. Players still here keep their places; the host's settings stay. */
  private async reopen(l: LobbyData): Promise<void> {
    await this.settle(); // count the finished game before forgetting it
    l.members = l.members.filter((m) => m.connected);
    if (!l.members.some((m) => m.id === l.hostId)) l.hostId = l.members[0]?.id ?? null;
    for (const m of l.members) { m.bot = null; m.missed = 0; m.missedTurn = undefined; m.offlineSince = null; m.ready = m.id === l.hostId; }
    l.started = false;
    for (const key of ['state', 'lstate', 'lturnNo', 'dstate', 'wstate', 'seatIds', 'ledger', 'chat', 'due', 'botAt', 'ludoAt', 'draughtsAt', 'whotAt', 'drematch', 'wrematch', 'lrematch', 'astate', 'aturnNo', 'ayoAt', 'arematch', 'sstate', 'sturnNo', 'snakesAt', 'srematch', 'xstate', 'xturnNo', 'xoAt', 'xrematch']) await this.io.storage.delete(key);
    await this.io.storage.put('lobby', l);
  }

  /**
   * Count finished online games with the gate. `only` limits it to some members (a player who resigned); otherwise everyone
   * who started the game and has not been counted yet. A failed call is simply tried again at the next chance.
   */
  private async settle(only?: number[]): Promise<void> {
    const gate = this.io.gate;
    if (!gate) return;
    const led = await this.io.storage.get<Ledger>('ledger');
    if (!led) return;
    let changed = false;
    for (const [key, userId] of Object.entries(led.users)) {
      const id = Number(key);
      if (led.counted.includes(id) || (only && !only.includes(id))) continue;
      try { await gate.finish(userId); led.counted.push(id); changed = true; } catch { /* later */ continue; }
      // That may have been their last free game today: tell them now, on every screen of theirs, without interrupting the game on it.
      try {
        const v = await gate.check(userId);
        if (!v.ok) for (const s of this.io.sockets()) if (this.idOf(s) === id) this.send(s, { t: 'limit', limit: v.limit });
      } catch { /* only a courtesy: the next new seat is refused all the same */ }
    }
    if (changed) await this.io.storage.put('ledger', led);
  }

  async closed(ws: RoomSocket, code: number): Promise<void> {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* already closed */ }
    await this.gone(ws);
  }

  async errored(ws: RoomSocket): Promise<void> { await this.gone(ws); }

  private async gone(ws: RoomSocket): Promise<void> {
    const id = this.idOf(ws);
    if (id === null) return;
    // The same player may already be back on a newer socket (phone changed network): then nothing changed.
    if (this.io.sockets().some((s) => s !== ws && this.idOf(s) === id)) return;
    const l = await this.lobby();
    const newHost = disconnect(l, id);
    if (l.game === 'ludo' && l.started && ((await this.io.storage.get<number[]>('lrematch')) ?? []).length > 0) {
      const g = await this.io.storage.get<ludo.Ludo>('lstate');
      if (g && g.winner !== null) await this.startLudoRematch(l, (await this.io.storage.get<number[]>('seatIds')) ?? []);
    }
    if (l.game === 'whot' && l.started && ((await this.io.storage.get<number[]>('wrematch')) ?? []).length > 0) {
      // Someone left while the others were waiting to play again: they no longer hold it up.
      const g = await this.io.storage.get<whot.Whot>('wstate');
      if (g && g.winner !== null) await this.startWhotRematch(l, (await this.io.storage.get<number[]>('seatIds')) ?? []);
    }
    await this.io.storage.put('lobby', l);
    await this.touch();
    await this.schedule(l, ws);
    if (newHost) this.everyone({ t: 'host', id: newHost.id, name: newHost.name });
    await this.broadcast(l);
  }}
