import { describe, expect, it } from 'vitest';
import { gateConfigFrom, supabaseAccounts, supabaseGate } from '../src';

const URL_ = 'https://demo.supabase.co';
const ID = '6f1c1c52-3a52-4b6b-9a3c-1f6e5a7d9b10';
const NOON = Date.UTC(2026, 11, 13, 12, 0); // 13:00 in Lagos, 2026-12-13

/** A tiny fake of the three Supabase endpoints the gate uses. */
function fakeSupabase(opts: { finished?: number; bonus?: number; authStatus?: number } = {}) {
  const seen: { url: string; headers: Record<string, string>; body?: unknown }[] = [];
  const f = (async (input: string, init: RequestInit = {}) => {
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    seen.push({ url: input, headers, body });
    if (input.endsWith('/auth/v1/user')) return opts.authStatus && opts.authStatus !== 200 ? new Response('{}', { status: opts.authStatus }) : Response.json({ id: headers.authorization === 'Bearer good' ? ID : 'not-a-uuid' });
    if (input.endsWith('/rpc/games_status')) return Response.json([{ finished: opts.finished ?? 0, bonus: opts.bonus ?? 0 }]);
    if (input.endsWith('/rpc/bump_finished') || input.endsWith('/rpc/grant_bonus') || input.endsWith('/rpc/grant_ad_bonus')) return Response.json(1);
    return new Response('?', { status: 404 });
  }) as unknown as typeof fetch;
  return { f, seen };
}
const cfg = (f: typeof fetch, free = 5) => ({ url: URL_, anonKey: 'anon', serviceKey: 'service', freeGames: free, fetch: f, now: () => NOON });

describe('gateConfigFrom', () => {
  it('needs all three secrets, and defaults to 5 free games', () => {
    expect(gateConfigFrom({})).toBeNull();
    expect(gateConfigFrom({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'a' })).toBeNull();
    expect(gateConfigFrom({ SUPABASE_URL: `${URL_}/`, SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_KEY: 's' })).toMatchObject({ url: URL_, freeGames: 5 });
    expect(gateConfigFrom({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_KEY: 's', FREE_ONLINE_GAMES: '3' })!.freeGames).toBe(3);
    expect(gateConfigFrom({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_KEY: 's', FREE_ONLINE_GAMES: '0' })!.freeGames).toBe(0);
    expect(gateConfigFrom({ SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_KEY: 's', FREE_ONLINE_GAMES: 'lots' })!.freeGames).toBe(5);
    const set = { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: 'a', SUPABASE_SERVICE_KEY: 's' };
    expect(gateConfigFrom(set)!.requireSignIn).toBeUndefined();
    expect(gateConfigFrom({ ...set, REQUIRE_SIGN_IN: '1' })!.requireSignIn).toBe(true);
  });
});

describe('supabaseGate', () => {
  it('asks who a token belongs to with the public key, never the service key', async () => {
    const s = fakeSupabase(); const g = supabaseGate(cfg(s.f));
    expect(await g.identify('good')).toBe(ID);
    expect(s.seen[0]!.headers).toMatchObject({ apikey: 'anon', authorization: 'Bearer good' });
    expect(JSON.stringify(s.seen[0])).not.toContain('service');
  });
  it('a missing, forged or expired token is a guest; a broken service is an error', async () => {
    expect(await supabaseGate(cfg(fakeSupabase().f)).identify(undefined)).toBeNull();
    expect(await supabaseGate(cfg(fakeSupabase().f)).identify('forged')).toBeNull(); // answers with a non-uuid
    expect(await supabaseGate(cfg(fakeSupabase({ authStatus: 401 }).f)).identify('old')).toBeNull();
    await expect(supabaseGate(cfg(fakeSupabase({ authStatus: 500 }).f)).identify('good')).rejects.toThrow();
  });
  it('checks today’s count (Lagos date) with the service key, and blocks at the limit', async () => {
    const s = fakeSupabase({ finished: 5 }); const g = supabaseGate(cfg(s.f));
    const v = await g.check(ID);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.limit).toEqual({ used: 5, allowed: 5, resetAt: Date.UTC(2026, 11, 13, 23, 0) });
    expect(s.seen[0]!.body).toEqual({ p_user: ID, p_day: '2026-12-13' });
    expect(s.seen[0]!.headers.authorization).toBe('Bearer service');
    expect((await supabaseGate(cfg(fakeSupabase({ finished: 4 }).f)).check(ID)).ok).toBe(true);
    expect((await supabaseGate(cfg(fakeSupabase({ finished: 5, bonus: 1 }).f)).check(ID)).ok).toBe(true);
    expect((await supabaseGate(cfg(fakeSupabase({ finished: 50 }).f, 0)).check(ID)).ok).toBe(true); // limit off
    expect((await supabaseGate(cfg(fakeSupabase({ finished: 50 }).f)).check(null)).ok).toBe(true);
  });
  it('counts a finished game against today', async () => {
    const s = fakeSupabase(); await supabaseGate(cfg(s.f)).finish(ID);
    expect(s.seen[0]!.url).toBe(`${URL_}/rest/v1/rpc/bump_finished`);
    expect(s.seen[0]!.body).toEqual({ p_user: ID, p_day: '2026-12-13' });
  });
  it('limit numbers and bonus for the app', async () => {
    const s = fakeSupabase({ finished: 3, bonus: 1 }); const a = supabaseAccounts(cfg(s.f));
    expect(await a.limitFor(ID)).toEqual({ used: 3, allowed: 6, resetAt: Date.UTC(2026, 11, 13, 23, 0), free: 5 });
    await a.grantBonus(ID);
    expect(s.seen.at(-1)!.url).toMatch(/grant_bonus$/);
    expect(await a.grantAdBonus(ID, 'TX1', 3)).toBe(1);
    expect(s.seen.at(-1)!.body).toEqual({ p_user: ID, p_day: '2026-12-13', p_tx: 'TX1', p_max: 3 });
  });
});
