import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { derToRaw, handleAdmobSsv, verifyAdmobSsv } from '../src';

const USER = '0b9f4e0a-3c0e-4a8a-9c36-0d6c1d5f2a11';
const NOW = Date.UTC(2026, 11, 18, 12, 0);
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const keys = [{ keyId: 7, base64: publicKey.export({ type: 'spki', format: 'der' }).toString('base64') }];
const b64url = (b: Buffer) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** An address the way Google builds it: the signed text, then signature and key_id last. */
function callback(over: Record<string, string> = {}, signWith = privateKey) {
  const p = { ad_network: '5450213213286189855', ad_unit: '1234567890', reward_amount: '1', reward_item: 'game', timestamp: String(NOW), transaction_id: 'TX0001', user_id: USER, ...over };
  const signed = new URLSearchParams(p).toString();
  return `https://rooms.example.workers.dev/admob-ssv?${signed}&signature=${b64url(sign('sha256', Buffer.from(signed), signWith))}&key_id=7`;
}

describe('AdMob server-side verification', () => {
  it('accepts a genuine callback and reads the reward from it', async () => {
    expect(await verifyAdmobSsv(callback(), keys, NOW)).toEqual({ ok: true, reward: { userId: USER, transactionId: 'TX0001', adUnit: '1234567890' } });
  });
  it('refuses a forged signature, a changed address, an unknown key and a stale callback', async () => {
    const other = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey;
    expect((await verifyAdmobSsv(callback({}, other), keys, NOW)).ok).toBe(false);
    expect((await verifyAdmobSsv(callback().replace('TX0001', 'TX0002'), keys, NOW)).ok).toBe(false);
    expect((await verifyAdmobSsv(callback().replace('key_id=7', 'key_id=8'), keys, NOW)).ok).toBe(false);
    expect((await verifyAdmobSsv(callback({ timestamp: String(NOW - 3 * 86_400_000) }), keys, NOW))).toEqual({ ok: false, reason: 'stale' });
    expect((await verifyAdmobSsv(callback({ user_id: 'someone' }), keys, NOW))).toEqual({ ok: false, reason: 'bad reward' });
    expect((await verifyAdmobSsv('https://x/admob-ssv?user_id=1', keys, NOW)).ok).toBe(false);
  });
  it('turns the DER signature into two padded 32 byte numbers', () => {
    const der = Uint8Array.from([0x30, 0x08, 0x02, 0x03, 0x00, 0x80, 0x01, 0x02, 0x01, 0x05]);
    const raw = derToRaw(der)!;
    expect([raw[30], raw[31], raw[63]]).toEqual([0x80, 0x01, 0x05]);
    expect(derToRaw(Uint8Array.from([1, 2, 3]))).toBeNull();
  });
  it('grants once per verified ad, honours the ad unit list, and asks Google again for an unknown key', async () => {
    const granted: string[] = []; let fetched = 0;
    const deps = { keys: async (force?: boolean) => { fetched += force ? 1 : 0; return force ? keys : []; }, grant: async (u: string, tx: string) => { granted.push(`${u}:${tx}`); return 1; }, now: NOW };
    expect(await handleAdmobSsv(callback(), deps)).toEqual({ status: 200, granted: true });
    expect(fetched).toBe(1);
    expect(granted).toEqual([`${USER}:TX0001`]);
    const live = { ...deps, keys: async () => keys };
    expect((await handleAdmobSsv(callback(), { ...live, units: ['999'] })).status).toBe(400);
    expect((await handleAdmobSsv(callback(), { ...live, units: ['1234567890'] })).status).toBe(200);
    expect(await handleAdmobSsv(callback(), { ...live, grant: async () => 0 })).toEqual({ status: 200, granted: false }); // a repeat
    expect((await handleAdmobSsv(callback(), { ...live, grant: async () => { throw new Error('db down'); } })).status).toBe(503);
    expect((await handleAdmobSsv(callback({}, generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey), live)).status).toBe(400);
  });
});
