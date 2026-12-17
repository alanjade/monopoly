import { freshAuth, supabase } from './auth';
import { NAME_MAX, cleanBy, loadName, loadProfile, replaceProfile, saveName } from './profile';
import type { Profile } from './profile';

/** What the `profiles` table holds for a player (see docs/supabase.sql). */
export interface CloudProfile { name: string; color: string; games: number; wins: number; since: string | null; /** The record of each game. Absent when the table has no such column yet. */ games_by_kind?: unknown }

export type Plan = { push: true } | { push: false; pull: true } | { push: false; pull: false };

/**
 * Which side wins when a player signs in on a phone that already has a record:
 * the record with more games is kept (totals are never added together, so a game is never counted twice).
 * The name and colour come from the cloud only on a phone that has no name yet (a new phone).
 */
export function plan(local: Pick<Profile, 'games'>, remote: Pick<CloudProfile, 'games'> | null): Plan {
  if (!remote) return { push: true };
  if (remote.games > local.games) return { push: false, pull: true };
  return remote.games === local.games ? { push: false, pull: false } : { push: true };
}

async function rest(path: string, init: RequestInit, token: string): Promise<Response | null> {
  const c = supabase();
  if (!c) return null;
  try {
    return await fetch(`${c.url}/rest/v1/${path}`, { ...init, headers: { 'content-type': 'application/json', apikey: c.key, authorization: `Bearer ${token}`, ...(init.headers ?? {}) } });
  } catch { return null; }
}

export async function pushProfile(): Promise<boolean> {
  const a = await freshAuth();
  if (!a) return false;
  const p = loadProfile();
  const row = { id: a.userId, name: loadName().trim().slice(0, NAME_MAX), color: p.color, games: p.games, wins: p.wins, since: p.since === null ? null : new Date(p.since).toISOString(), updated_at: new Date().toISOString() };
  const send = (body: object) => rest('profiles?on_conflict=id', { method: 'POST', headers: { prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(body) }, a.accessToken);
  // An empty per-game record is left out, so it never wipes the one another phone saved.
  let res = await send(Object.keys(p.by).length ? { ...row, games_by_kind: p.by } : row);
  // A table without the games_by_kind column refuses the row (400): save the rest.
  if (res?.status === 400) res = await send(row);
  return !!res?.ok;
}

/** Bring this phone and the cloud into line (see `plan`). Best effort: the game never waits on it or fails because of it. */
export async function syncProfile(): Promise<'pushed' | 'pulled' | 'same' | 'offline'> {
  const a = await freshAuth();
  if (!a) return 'offline';
  const read = (columns: string) => rest(`profiles?select=${columns}&id=eq.${encodeURIComponent(a.userId)}`, { method: 'GET' }, a.accessToken);
  let res = await read('name,color,games,wins,since,games_by_kind');
  const perGame = res?.status !== 400;
  if (!perGame) res = await read('name,color,games,wins,since');
  if (!res?.ok) return 'offline';
  const rows = (await res.json().catch(() => null)) as CloudProfile[] | null;
  const remote = Array.isArray(rows) && rows[0] ? rows[0] : null;
  const local = loadProfile();
  const p = plan(local, remote);
  if (p.push) return (await pushProfile()) ? 'pushed' : 'offline';
  if (!remote) return 'same';
  const by = cleanBy(remote.games_by_kind);
  const remoteHasBy = Object.keys(by).length > 0;
  const localHasBy = Object.keys(local.by).length > 0;
  if (!p.pull) {
    // The totals agree, but only one side knows how they split between the games.
    if (perGame && localHasBy && !remoteHasBy) return (await pushProfile()) ? 'pushed' : 'offline';
    if (remoteHasBy && !localHasBy) { replaceProfile({ ...local, by }); return 'pulled'; }
    return 'same';
  }
  const since = remote.since ? Date.parse(remote.since) : NaN;
  replaceProfile({ ...local, by: remoteHasBy ? by : local.by, color: loadName().trim() ? local.color : remote.color, games: remote.games, wins: Math.min(remote.wins, remote.games), since: Number.isFinite(since) ? (local.since === null ? since : Math.min(local.since, since)) : local.since });
  if (!loadName().trim() && remote.name) saveName(remote.name);
  return 'pulled';
}

/** After something on the profile changed: send it up if the player is signed in. Never throws. */
export function pushSoon(): void { void pushProfile().catch(() => undefined); }
