// @vitest-environment jsdom
// @vitest-environment-options {"url": "http://127.0.0.1:8787/"}
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchLimit, guestBlocked, noteOnlineFinish } from '@/lib/limits';
import { WIFI_KEY, roomsHttp, roomsUrl } from '@/lib/rooms-url';

/** The Android app's pages come from the phone's own server at 127.0.0.1:8787, but "Play online" there must reach the cloud rooms and its daily limit. */
const json = (data: unknown) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
const signIn = () => window.localStorage.setItem('lagos-tycoon:auth:v1', JSON.stringify({ accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, userId: 'u1', email: 'a@b.co' }));
const read = (rel: string) => readFileSync(join(process.cwd(), '../..', rel), 'utf8'); // tests run from apps/web

beforeEach(() => { window.localStorage.clear(); sessionStorage.clear(); vi.stubEnv('NEXT_PUBLIC_CLOUD_ROOMS_URL', 'wss://rooms.example/'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon'); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('the Android app, online', () => {
  it('runs on the phone\'s own address', () => {
    expect(window.location.origin).toBe('http://127.0.0.1:8787');
  });

  it('asks the cloud rooms server for the daily limit, with the player\'s sign-in', async () => {
    signIn();
    const f = vi.fn(async () => json({ enabled: true, signedIn: true, free: 5, used: 5, allowed: 5, resetAt: 1 }));
    vi.stubGlobal('fetch', f);
    expect(roomsUrl()).toBe('wss://rooms.example');
    expect(await fetchLimit()).toMatchObject({ used: 5, allowed: 5 });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://rooms.example/limit');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok');
  });

  it('keeps Wi-Fi play on the phone, where there is no limit', () => {
    sessionStorage.setItem(WIFI_KEY, '1');
    expect(roomsHttp()).toBe('http://127.0.0.1:8787');
  });

  it('stops a guest after the day\'s games when the build sets the guest limit', () => {
    vi.stubEnv('NEXT_PUBLIC_GUEST_ONLINE_GAMES', '1');
    expect(guestBlocked()).toBe(false);
    noteOnlineFinish();
    expect(guestBlocked()).toBe(true);
  });
});

describe('the build settings that make that work', () => {
  it('the APK build gets the cloud rooms URL and the same guest limit as the website', () => {
    const wf = read('.github/workflows/android.yml');
    expect(wf).toContain('NEXT_PUBLIC_CLOUD_ROOMS_URL: ${{ vars.ROOMS_URL }}');
    expect(wf).toContain('NEXT_PUBLIC_GUEST_ONLINE_GAMES: ${{ vars.GUEST_ONLINE_GAMES }}');
  });

  it('the rooms server is deployed allowing the app\'s own address', () => {
    expect(read('.github/workflows/deploy.yml')).toContain('http://127.0.0.1:8787');
  });
});
