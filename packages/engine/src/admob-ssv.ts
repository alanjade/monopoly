/**
 * AdMob server-side verification (SSV) for rewarded ads. When a player finishes a rewarded ad, Google calls our server with a signed
 * address. We check Google's signature, so a player cannot fake having watched an ad, and only then grant the bonus game.
 * Google's doc: https://developers.google.com/admob/android/ssv
 */
export const ADMOB_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';

/** One of Google's public verifying keys: `base64` is the DER (SPKI) public key. */
export interface AdmobKey { keyId: number; base64: string }
export interface AdmobReward { userId: string; transactionId: string; adUnit: string | null }
export type SsvResult = { ok: true; reward: AdmobReward } | { ok: false; reason: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A callback older than this is not accepted, which limits how long a leaked address could be replayed. */
const MAX_AGE_MS = 24 * 3_600_000;

const bytes = (b64: string): Uint8Array<ArrayBuffer> => {
  const std = b64.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(std + '='.repeat((4 - (std.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

/** Google signs with ECDSA and sends the DER form; WebCrypto wants the two 32 byte numbers side by side. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (der[0] !== 0x30) return null;
  let i = 2;
  if (der[1]! & 0x80) i = 2 + (der[1]! & 0x7f);
  const out = new Uint8Array(64);
  for (let half = 0; half < 2; half++) {
    if (der[i] !== 0x02) return null;
    const len = der[i + 1]!;
    let n = der.slice(i + 2, i + 2 + len);
    while (n.length > 32 && n[0] === 0) n = n.slice(1);
    if (n.length > 32 || n.length === 0) return null;
    out.set(n, half * 32 + (32 - n.length));
    i += 2 + len;
  }
  return out;
}

/**
 * Check a callback address. `rawUrl` is the full URL as Google sent it: the signature covers the query text exactly as sent
 * (everything before `&signature=`), so it must not be re-encoded.
 */
export async function verifyAdmobSsv(rawUrl: string, keys: AdmobKey[], now = Date.now()): Promise<SsvResult> {
  const q = rawUrl.indexOf('?');
  if (q < 0) return { ok: false, reason: 'no query' };
  const query = rawUrl.slice(q + 1);
  const cut = query.indexOf('&signature=');
  if (cut < 0) return { ok: false, reason: 'no signature' };
  const signed = query.slice(0, cut);
  const params = new URLSearchParams(query);
  const signature = params.get('signature'), keyId = Number(params.get('key_id'));
  const key = keys.find((k) => k.keyId === keyId);
  if (!signature || !key) return { ok: false, reason: 'unknown key' };
  let valid = false;
  try {
    const raw = derToRaw(bytes(signature));
    if (!raw) return { ok: false, reason: 'bad signature' };
    const pub = await crypto.subtle.importKey('spki', bytes(key.base64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pub, raw, new TextEncoder().encode(signed) as Uint8Array<ArrayBuffer>);
  } catch { return { ok: false, reason: 'bad signature' }; }
  if (!valid) return { ok: false, reason: 'bad signature' };
  const userId = params.get('user_id') ?? '', transactionId = params.get('transaction_id') ?? '';
  const stamp = Number(params.get('timestamp'));
  if (!UUID.test(userId) || !/^[\w-]{4,128}$/.test(transactionId)) return { ok: false, reason: 'bad reward' };
  if (!Number.isFinite(stamp) || Math.abs(now - stamp) > MAX_AGE_MS) return { ok: false, reason: 'stale' };
  return { ok: true, reward: { userId, transactionId, adUnit: params.get('ad_unit') } };
}

let cached: { at: number; keys: AdmobKey[] } | null = null;
/** Google's current keys, kept for an hour. Asked again at once when a callback names a key we do not know. */
export async function fetchAdmobKeys(doFetch: typeof fetch = fetch, force = false, now = Date.now()): Promise<AdmobKey[]> {
  if (!force && cached && now - cached.at < 3_600_000) return cached.keys;
  const res = await doFetch(ADMOB_KEYS_URL);
  if (!res.ok) throw new Error(`keys failed (${res.status})`);
  const body = (await res.json()) as { keys?: { keyId?: number; base64?: string }[] };
  const keys = (body.keys ?? []).flatMap((k) => (typeof k.keyId === 'number' && typeof k.base64 === 'string' ? [{ keyId: k.keyId, base64: k.base64 }] : []));
  cached = { at: now, keys };
  return keys;
}
export const forgetAdmobKeys = (): void => { cached = null; };

export interface SsvDeps {
  keys: (force?: boolean) => Promise<AdmobKey[]>;
  /** Give one bonus game. 1 when granted, 0 when it was already counted or the player has reached the day's cap. */
  grant: (userId: string, transactionId: string) => Promise<number>;
  /** If set, only rewards from these ad units count. */
  units?: string[];
  now?: number;
}

/** The whole callback: the HTTP status to answer Google with. 200 means "received" (also for a repeat or a capped player). */
export async function handleAdmobSsv(rawUrl: string, deps: SsvDeps): Promise<{ status: number; granted: boolean }> {
  try {
    let r = await verifyAdmobSsv(rawUrl, await deps.keys(), deps.now);
    if (!r.ok && r.reason === 'unknown key') r = await verifyAdmobSsv(rawUrl, await deps.keys(true), deps.now);
    if (!r.ok) return { status: 400, granted: false };
    if (deps.units?.length && !deps.units.includes(r.reward.adUnit ?? '')) return { status: 400, granted: false };
    return { status: 200, granted: (await deps.grant(r.reward.userId, r.reward.transactionId)) > 0 };
  } catch { return { status: 503, granted: false }; }
}
