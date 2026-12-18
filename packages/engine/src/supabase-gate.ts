import { lagosDay, nextLagosMidnight, verdict } from './gate';
import type { LimitInfo, RoomGate } from './gate';

/** Where the limit's data lives (see docs/supabase.sql and docs/limits.md). All of it comes from the host's settings. */
export interface SupabaseGateConfig {
  /** https://xxxx.supabase.co */ url: string;
  /** The public (anon / publishable) key: only used to ask who a sign-in token belongs to. */ anonKey: string;
  /** The secret service key. Lives on the server only; it can change counts, so it never goes near a browser. */ serviceKey: string;
  /** Free online games a day. 0 turns the limit off (games are still counted). */ freeGames: number;
  /** Refuse guests, who otherwise have no limit at all. */ requireSignIn?: boolean;
  fetch?: typeof fetch;
  now?: () => number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Build the config from a host's environment, or null when sign-in limits are not set up (then rooms have no limit). */
export function gateConfigFrom(env: { SUPABASE_URL?: string; SUPABASE_ANON_KEY?: string; SUPABASE_SERVICE_KEY?: string; FREE_ONLINE_GAMES?: string; REQUIRE_SIGN_IN?: string }): SupabaseGateConfig | null {
  const url = (env.SUPABASE_URL ?? '').trim().replace(/\/$/, '');
  const anonKey = (env.SUPABASE_ANON_KEY ?? '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_KEY ?? '').trim();
  if (!url || !anonKey || !serviceKey) return null;
  const n = env.FREE_ONLINE_GAMES === undefined || env.FREE_ONLINE_GAMES === '' ? 5 : Number(env.FREE_ONLINE_GAMES);
  return { url, anonKey, serviceKey, freeGames: Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 5, ...(env.REQUIRE_SIGN_IN === '1' ? { requireSignIn: true } : {}) };
}

/** The data calls, shared by the room's gate and the small /limit and /bonus endpoints. */
export function supabaseAccounts(cfg: SupabaseGateConfig) {
  const doFetch = cfg.fetch ?? fetch;
  const now = cfg.now ?? Date.now;

  const rpc = async <T,>(fn: string, body: object): Promise<T> => {
    const res = await doFetch(`${cfg.url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: cfg.serviceKey, authorization: `Bearer ${cfg.serviceKey}` },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`${fn} failed (${res.status})`);
    return (await res.json()) as T;
  };

  /** The user id a sign-in token belongs to, or null if it is missing, expired or forged. Throws only when the service cannot be reached. */
  const identify = async (auth: string | undefined): Promise<string | null> => {
    if (!auth || auth.length > 4000) return null;
    const res = await doFetch(`${cfg.url}/auth/v1/user`, { headers: { apikey: cfg.anonKey, authorization: `Bearer ${auth}` } });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error(`auth failed (${res.status})`);
    const user = (await res.json().catch(() => null)) as { id?: unknown } | null;
    return typeof user?.id === 'string' && UUID.test(user.id) ? user.id : null;
  };

  const status = async (userId: string): Promise<{ finished: number; bonus: number }> => {
    const rows = await rpc<{ finished: number; bonus: number }[]>('games_status', { p_user: userId, p_day: lagosDay(now()) });
    return { finished: Number(rows[0]?.finished ?? 0), bonus: Number(rows[0]?.bonus ?? 0) };
  };

  /** Today's numbers for a player, as the limit screen and the "3 of 5 left" line show them. */
  const limitFor = async (userId: string): Promise<LimitInfo & { free: number }> => {
    const s = await status(userId);
    return { used: s.finished, allowed: cfg.freeGames + s.bonus, resetAt: nextLagosMidnight(now()), free: cfg.freeGames };
  };

  const grantBonus = async (userId: string): Promise<number> => Number(await rpc<number>('grant_bonus', { p_user: userId, p_day: lagosDay(now()) }));

  /** One bonus game for a verified rewarded ad. 1 when granted; 0 when this ad was already counted or `max` ads were counted today. */
  const grantAdBonus = async (userId: string, transactionId: string, max: number): Promise<number> =>
    Number(await rpc<number>('grant_ad_bonus', { p_user: userId, p_day: lagosDay(now()), p_tx: transactionId, p_max: max }));

  return { identify, status, limitFor, grantBonus, grantAdBonus, rpc, cfg };
}

export function supabaseGate(cfg: SupabaseGateConfig): RoomGate {
  const a = supabaseAccounts(cfg);
  return {
    requireSignIn: cfg.requireSignIn,
    identify: a.identify,
    check: async (userId) => (userId === null ? { ok: true } : verdict(cfg.freeGames, await a.status(userId), (cfg.now ?? Date.now)())),
    finish: async (userId) => { await a.rpc<number>('bump_finished', { p_user: userId, p_day: lagosDay((cfg.now ?? Date.now)()) }); },
  };
}
