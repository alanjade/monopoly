/**
 * One tournament from registration to champion: who is in it, which room each open match uses and when a no-show forfeits.
 * Pure functions over plain data, so the Worker only stores it and sets an alarm.
 */
import { MAX_DRAWS, MAX_PLAYERS, createTournament, forfeit, openMatches, reportGame } from './tournament';
import type { Tournament, TournamentGame } from './tournament';
import * as table from './tournament-table';
import { cleanDraughtsMode, cleanName } from './lobby';
import type { Mode } from './draughts';

export const NO_SHOW_MS = 3 * 60 * 1000;

export interface Pairing { room: string; arrived: string[]; /** Set until both players have arrived. */ deadline: number | null }
export interface Event {
  title: string;
  game: TournamentGame;
  /** Draughts only. */
  mode: Mode;
  /** Account ids are private: `publicView` replaces them with numbers. */
  players: { userId: string; name: string }[];
  /** Two-player knockout (Draughts). */
  bracket: Tournament | null;
  /** Last place out each round (Whot!). Only one of `bracket` and `elim` is set once the event has started. */
  elim?: table.Elimination | null;
  /** Keyed by `round:index`, for matches being played. */
  pairings: Record<string, Pairing>;
}

export class TournamentError extends Error {
  constructor(public code: 'closed' | 'full' | 'need_players' | 'not_playing') { super(code); }
}

export const newEvent = (raw: { title?: unknown; game?: unknown; mode?: unknown }): Event => ({
  title: (typeof raw.title === 'string' ? raw.title.trim().slice(0, 40) : '') || 'Tournament',
  game: raw.game === 'whot' ? 'whot' : 'draughts',
  mode: cleanDraughtsMode(raw.mode),
  players: [], bracket: null, elim: null, pairings: {},
});

/** Registration is closed once the draw has been made. */
export const started = (e: Event): boolean => e.bracket !== null || (e.elim ?? null) !== null;
/** Who has finished the whole event, if anyone. */
const winnerOf = (e: Event): string | null => e.bracket?.champion ?? e.elim?.champion ?? null;

export function register(e: Event, userId: string, name: unknown): Event {
  if (started(e)) throw new TournamentError('closed');
  if (e.players.some((p) => p.userId === userId)) return e;
  if (e.players.length >= MAX_PLAYERS) throw new TournamentError('full');
  return { ...e, players: [...e.players, { userId, name: cleanName(name, e.players.map((p) => p.name), e.players.length + 1) }] };
}

export function withdraw(e: Event, userId: string): Event {
  if (started(e)) throw new TournamentError('closed');
  return { ...e, players: e.players.filter((p) => p.userId !== userId) };
}

const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const roomCode = (rand: () => number) => Array.from({ length: 6 }, () => ROOM_LETTERS[Math.floor(rand() * ROOM_LETTERS.length)]).join('');

/** Gives every newly open match a room and a no-show deadline, and drops the finished ones. */
function pair(e: Event, now: number, rand: () => number): Event {
  const pairings: Record<string, Pairing> = {};
  const open = e.elim ? table.openTables(e.elim) : openMatches(e.bracket!);
  for (const { round, index } of open) {
    const key = `${round}:${index}`;
    pairings[key] = e.pairings[key] ?? { room: roomCode(rand), arrived: [], deadline: now + NO_SHOW_MS };
  }
  return { ...e, pairings };
}

export function start(e: Event, now: number, rand: () => number): Event {
  if (started(e)) throw new TournamentError('closed');
  if (e.players.length < 2) throw new TournamentError('need_players');
  if (e.game === 'whot') return pair({ ...e, elim: table.createElimination(e.players.map((p) => p.userId), rand) }, now, rand);
  return pair({ ...e, bracket: createTournament(e.game, e.players.map((p) => p.userId), rand) }, now, rand);
}

function place(key: string): [number, number] {
  const [round, index] = key.split(':').map(Number);
  return [round!, index!];
}

/** A player has connected to their match room. */
export function arrive(e: Event, key: string, userId: string): Event {
  const p = e.pairings[key];
  const [round, index] = place(key);
  const seated = e.elim ? e.elim.rounds[round]?.[index]?.players : e.bracket?.rounds[round]?.[index]?.players;
  if (!p || !seated?.includes(userId)) throw new TournamentError('not_playing');
  const arrived = p.arrived.includes(userId) ? p.arrived : [...p.arrived, userId];
  return { ...e, pairings: { ...e.pairings, [key]: { ...p, arrived } } };
}

/** Both players are in the room and the match has started, so nobody can forfeit for not showing. */
export function begin(e: Event, key: string): Event {
  const p = e.pairings[key];
  if (!p) throw new TournamentError('not_playing');
  return { ...e, pairings: { ...e.pairings, [key]: { ...p, deadline: null } } };
}

/** The match room reports a finished game (`winner` null for a draw). Never called from a player's device. */
export function result(e: Event, key: string, winner: string | null, now: number, rand: () => number, tiebreak: string | null = null): Event {
  if (!e.pairings[key]) throw new TournamentError('not_playing');
  const bracket = reportGame(e.bracket!, ...place(key), winner, tiebreak);
  return pair({ ...e, bracket }, now, rand);
}

/** The room reports a finished table: every player at it, best first. */
export function tableResult(e: Event, key: string, ranking: string[], now: number, rand: () => number): Event {
  if (!e.pairings[key] || !e.elim) throw new TournamentError('not_playing');
  try { return pair({ ...e, elim: table.reportTable(e.elim, ...place(key), ranking, rand) }, now, rand); } catch { throw new TournamentError('not_playing'); }
}

/** Forfeits overdue matches. If neither player came, the first one listed goes through so the bracket can go on. */
export function expire(e: Event, now: number, rand: () => number): Event {
  let next = e;
  for (const [key, p] of Object.entries(e.pairings)) {
    if (p.deadline === null || p.deadline > now) continue;
    const [round, index] = place(key);
    if (next.elim) {
      // The absent are out; whoever came plays on at a table with a new room (a spare, so nobody else is dropped).
      const { [key]: _gone, ...rest } = next.pairings;
      next = pair({ ...next, pairings: rest, elim: table.noShow(next.elim, round, index, p.arrived, rand) }, now, rand);
      continue;
    }
    if (!next.bracket) continue;
    const players = next.bracket.rounds[round]![index]!.players;
    const absent = p.arrived[0] === players[1] ? players[0]! : players[1]!;
    next = pair({ ...next, bracket: forfeit(next.bracket, round, index, absent) }, now, rand);
  }
  return next;
}

export const nextDeadline = (e: Event): number | null => {
  const all = Object.values(e.pairings).flatMap((p) => (p.deadline === null ? [] : [p.deadline]));
  return all.length ? Math.min(...all) : null;
};

/** What `viewer` may see: player numbers instead of account ids, and room codes for their own match only. */
export function publicView(e: Event, viewer: string | null) {
  const num = (id: string | null) => (id === null ? null : e.players.findIndex((p) => p.userId === id));
  return {
    title: e.title, game: e.game, mode: e.mode, players: e.players.map((p) => p.name), you: viewer === null || num(viewer)! < 0 ? null : num(viewer),
    champion: num(winnerOf(e)), maxDraws: MAX_DRAWS,
    /** `table`: last place out each round (Whot!); `knockout`: two-player matches (Draughts). */
    format: e.game === 'whot' ? 'table' as const : 'knockout' as const,
    started: started(e),
    /** Table format: each round's tables, who finished where, and the final places so far (joint places share a number). */
    tables: e.elim?.rounds.map((r, round) => r.map((t, index) => {
      const mine = viewer !== null && t.players.includes(viewer);
      const open = e.pairings[`${round}:${index}`];
      return {
        players: t.players.map(num), ranking: t.ranking ? t.ranking.map(num) : null, spare: t.spare,
        room: mine ? open?.room ?? null : null, due: mine ? open?.deadline ?? null : null,
      };
    })) ?? null,
    places: e.elim ? table.placings(e.elim, e.players.length).map((p) => ({ player: num(p.id)!, place: p.place })) : null,
    rounds: e.bracket?.rounds.map((r, round) => r.map((m, index) => ({
      players: m.players.map(num), wins: m.wins, draws: m.draws, winner: num(m.winner),
      room: viewer !== null && m.players.includes(viewer) ? e.pairings[`${round}:${index}`]?.room ?? null : null,
      /** When a player who has not come to the room yet forfeits (ms), for the two players in the match only. */
      due: viewer !== null && m.players.includes(viewer) ? e.pairings[`${round}:${index}`]?.deadline ?? null : null,
    }))) ?? null,
  };
}

/** One line of the public list of tournaments. */
export interface Summary { name: string; title: string; game: TournamentGame; players: number; state: 'signup' | 'playing' | 'done' }
export interface ListEntry extends Summary { /** When it last changed (ms). */ at: number }
/** A finished tournament stays in the list for a day; one nobody touches for a week is dropped. */
export const DONE_LISTED_MS = 24 * 60 * 60 * 1000;
export const IDLE_LISTED_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_LISTED = 50;

export const summary = (e: Event, name: string): Summary => ({
  name, title: e.title, game: e.game, players: e.players.length,
  state: !started(e) ? 'signup' : winnerOf(e) !== null ? 'done' : 'playing',
});

/** What the public list shows: open ones first, then those being played, then the finished; newest first within each. */
export function listed(entries: ListEntry[], now: number): Summary[] {
  const rank = { signup: 0, playing: 1, done: 2 } as const;
  return entries
    .filter((x) => now - x.at < (x.state === 'done' ? DONE_LISTED_MS : IDLE_LISTED_MS))
    .sort((a, b) => rank[a.state] - rank[b.state] || b.at - a.at)
    .slice(0, MAX_LISTED)
    .map(({ at: _at, ...rest }) => rest);
}
