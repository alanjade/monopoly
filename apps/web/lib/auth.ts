import type { Key } from './i18n';

/**
 * Sign-in with Supabase Auth: a one-time code sent to an email address (no password, no SMS).
 * Talks to the Supabase REST endpoints directly, so there is no extra package. Off until both
 * NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are set; the game works the same without it.
 */
export interface AuthSession { accessToken: string; refreshToken: string; /** ms epoch */ expiresAt: number; userId: string; email: string }

const KEY = 'lagos-tycoon:auth:v1';
const SKEW = 60_000; // refresh a minute early

/** Read at call time (Next puts the values in at build time). */
function config(): { url: string; key: string } | null {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/$/, '');
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  return url && key ? { url, key } : null;
}
export const authConfigured = (): boolean => config() !== null;
/** For the data calls in cloud.ts. */
export const supabase = (): { url: string; key: string } | null => config();

/** `key` is the translation the screen shows; `message` stays English for logs and for the refresh check below. */
export class AuthError extends Error {
  constructor(message: string, public key: Key = 'auth.failed') { super(message); }
}

const looksLikeEmail = (s: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
export const cleanEmail = (raw: string): string => raw.trim().toLowerCase();
export const isEmail = (raw: string): boolean => looksLikeEmail(cleanEmail(raw));

async function call(path: string, body: unknown, bearer?: string): Promise<Record<string, unknown>> {
  const c = config();
  if (!c) throw new AuthError('Sign-in is not set up yet.', 'auth.notSetUp');
  let res: Response;
  try {
    res = await fetch(`${c.url}/auth/v1${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: c.key, ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch { throw new AuthError('Could not reach the server. Check your data and try again.', 'auth.network'); }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const code = String(data.error_code ?? '');
    if (res.status === 429 || code.includes('rate_limit')) throw new AuthError('Too many tries. Wait a minute and try again.', 'auth.rate');
    if (code === 'otp_expired') throw new AuthError('That code has expired. Ask for a new one.', 'auth.expired');
    throw res.status >= 500 ? new AuthError('The server had a problem. Try again in a moment.', 'auth.server') : new AuthError('That did not work. Check it and try again.', 'auth.failed');
  }
  return data;
}

/** Email a one-time code (creates the account on first use). */
export async function requestCode(email: string): Promise<void> {
  const e = cleanEmail(email);
  if (!looksLikeEmail(e)) throw new AuthError('Enter a valid email address.', 'auth.email');
  await call('/otp', { email: e, create_user: true });
}

function toSession(d: Record<string, unknown>, fallbackEmail: string): AuthSession {
  const user = (d.user ?? {}) as { id?: string; email?: string };
  if (typeof d.access_token !== 'string' || typeof d.refresh_token !== 'string' || typeof user.id !== 'string') throw new AuthError('That did not work. Check it and try again.', 'auth.failed');
  const ttl = typeof d.expires_in === 'number' ? d.expires_in : 3600;
  return { accessToken: d.access_token, refreshToken: d.refresh_token, expiresAt: Date.now() + ttl * 1000, userId: user.id, email: user.email ?? fallbackEmail };
}

function keep(s: AuthSession): AuthSession { try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: signed in until the page closes */ } return s; }

/** Check the code from the email; on success the player is signed in. */
export async function verifyCode(email: string, code: string): Promise<AuthSession> {
  const e = cleanEmail(email);
  const token = code.replace(/\s/g, '');
  if (!/^\d{6,8}$/.test(token)) throw new AuthError('The code is the 6 to 8 digits in the email.', 'auth.digits');
  return keep(toSession(await call('/verify', { type: 'email', email: e, token }), e));
}

export function loadAuth(): AuthSession | null {
  try {
    const s = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<AuthSession> | null;
    if (!s || typeof s.accessToken !== 'string' || typeof s.refreshToken !== 'string' || typeof s.userId !== 'string' || typeof s.email !== 'string' || typeof s.expiresAt !== 'number') return null;
    return s as AuthSession;
  } catch { return null; }
}

/** A usable access token, refreshed when it is about to expire. Null when signed out (or the sign-in has lapsed). */
export async function freshAuth(): Promise<AuthSession | null> {
  const s = loadAuth();
  if (!s || !config()) return null;
  if (s.expiresAt - SKEW > Date.now()) return s;
  try {
    const d = await call('/token?grant_type=refresh_token', { refresh_token: s.refreshToken });
    return keep(toSession(d, s.email));
  } catch (e) {
    // A refused refresh means the sign-in is over; a network problem just means try later.
    if (e instanceof AuthError && /did not work/.test(e.message)) signOutLocal();
    return null;
  }
}

function signOutLocal(): void { try { window.localStorage.removeItem(KEY); } catch { /* ignore */ } }

/**
 * Delete the signed-in player's account and everything kept for it online (profile, daily counts, ad rewards) through the
 * `delete_my_account` SQL function (docs/supabase.sql). The record on this phone stays. Throws an AuthError when it did not happen.
 */
export async function deleteAccount(): Promise<void> {
  const c = config();
  const s = await freshAuth();
  if (!c || !s) throw new AuthError('You are not signed in.', 'auth.failed');
  let res: Response;
  try {
    res = await fetch(`${c.url}/rest/v1/rpc/delete_my_account`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', apikey: c.key, authorization: `Bearer ${s.accessToken}` },
      body: '{}',
    });
  } catch { throw new AuthError('Could not reach the server. Check your data and try again.', 'auth.network'); }
  if (!res.ok) throw res.status >= 500 ? new AuthError('The server had a problem. Try again in a moment.', 'auth.server') : new AuthError('That did not work. Check it and try again.', 'auth.failed');
  signOutLocal();
}

export async function signOut(): Promise<void> {
  const s = loadAuth();
  signOutLocal();
  if (s && config()) { try { await call('/logout', {}, s.accessToken); } catch { /* signed out here either way */ } }
}
