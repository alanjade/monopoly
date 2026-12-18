import type { tournamentService } from '@lagos/engine';
import { freshAuth } from './auth';
import { roomsHttp } from './online';
import { isLocalServer, lanTicket } from './lan-ticket';

/** What the rooms server tells one player about a tournament (account ids are already replaced by player numbers). */
export type TournamentView = ReturnType<typeof tournamentService.publicView> & { /** True when the server will let this player create and start tournaments. */ admin?: boolean; /** The server's clock (ms) when it answered. */ now?: number; /** Milliseconds to add to this phone's clock to get the server's (0 when the server sent no time). */ skew?: number };
export type TournamentAction = 'create' | 'join' | 'leave' | 'start';
export type TournamentReply = { ok: true; view: TournamentView } | { ok: false; error: string; /** On `not_found`: whether this player may create it. */ admin?: boolean };

/** Same rule as the rooms server: lower-case letters, numbers and dashes, 3 to 32 long. */
export const isTournamentName = (s: string): boolean => /^[a-z0-9-]{3,32}$/.test(s);
export const cleanTournamentName = (raw: string): string => raw.trim().toLowerCase().replace(/\s+/g, '-');

/**
 * One call to a tournament. GET reads it; the actions are POSTs. The player's sign-in token says who is asking:
 * the server never trusts an id from the page. `error` is the server's code (`not_found`, `closed`, `sign_in`…),
 * or `unavailable` when the server cannot be reached.
 */
export async function callTournament(name: string, action?: TournamentAction, body?: Record<string, unknown>): Promise<TournamentReply> {
  try {
    const headers: Record<string, string> = {};
    // A laptop host has no accounts, so a phone's own ticket stands in for the sign-in token.
    if (isLocalServer(roomsHttp())) headers.authorization = `Bearer ${lanTicket()}`;
    else { const auth = await freshAuth(); if (auth) headers.authorization = `Bearer ${auth.accessToken}`; }
    if (action) headers['content-type'] = 'application/json';
    const sent = Date.now();
    const res = await fetch(`${roomsHttp()}/tournament/${name}${action ? `/${action}` : ''}`, {
      method: action ? 'POST' : 'GET', cache: 'no-store', headers, ...(action ? { body: JSON.stringify(body ?? {}) } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) return { ok: false, error: typeof data.error === 'string' ? data.error : 'unavailable', admin: data.admin === true };
    // Where the phone's clock stands against the server's, taken at the middle of the round trip.
    if (typeof data.now === 'number') data.skew = data.now - (sent + Date.now()) / 2;
    return { ok: true, view: data as unknown as TournamentView };
  } catch { return { ok: false, error: 'unavailable' }; }
}

/** The player's open match: its room, and when they forfeit if nobody has come yet (null once play has begun). */
export function myOpenMatch(v: TournamentView): { room: string; due: number | null } | null {
  for (const round of v.rounds ?? []) for (const m of round) if (m.room && m.winner === null) return { room: m.room, due: m.due };
  for (const round of v.tables ?? []) for (const x of round) if (x.room && x.ranking === null) return { room: x.room, due: x.due };
  return null;
}

export type TournamentSummary = tournamentService.Summary;

/** The public list of tournaments, or null when the server has no list (or cannot be reached). */
export async function fetchTournaments(signal?: AbortSignal): Promise<TournamentSummary[] | null> {
  try {
    const res = await fetch(`${roomsHttp()}/tournaments`, { signal, cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { tournaments?: TournamentSummary[] };
    return Array.isArray(data.tournaments) ? data.tournaments : null;
  } catch { return null; }
}
