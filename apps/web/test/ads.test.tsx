// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AdSlot } from '@/components/AdSlot';
import { GET } from '@/app/ads.txt/route';
import { watchForBonus } from '@/lib/ads';
import { prepareWebReward, webRewardOn } from '@/lib/web-ads';
import type { ShowAd } from '@/lib/web-ads';

const SIGNED_IN = { accessToken: 'tok', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, userId: 'u1', email: 'a@b.co' };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

beforeEach(() => { window.localStorage.clear(); document.head.querySelectorAll('script[data-adsense]').forEach((s) => s.remove()); });
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); delete (window as { Capacitor?: unknown }).Capacitor; });

describe('web rewarded ad', () => {
  const on = () => { vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456'); vi.stubEnv('NEXT_PUBLIC_WEB_REWARDED', '1'); window.adsbygoogle = []; };
  type Break = { beforeReward: (f: () => void) => void; adViewed: () => void; adDismissed: () => void; adBreakDone: () => void };
  const lastBreak = () => window.adsbygoogle![window.adsbygoogle!.length - 1] as Break;

  it('is off without the switch, and inside the app', () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456');
    expect(webRewardOn()).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_WEB_REWARDED', '1');
    expect(webRewardOn()).toBe(true);
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(webRewardOn()).toBe(false);
  });
  it('says earned only when the ad was watched to the end', async () => {
    on();
    for (const [event, result] of [['adViewed', 'earned'], ['adDismissed', 'closed']] as const) {
      let show: ShowAd | null = null;
      prepareWebReward((s) => { show = s; });
      const b = lastBreak();
      b.beforeReward(() => { b[event](); b.adBreakDone(); });
      expect(await show!()).toBe(result);
    }
  });
  it('reports no ad, and grants nothing for one that was closed', async () => {
    on();
    const ready = vi.fn();
    prepareWebReward(ready);
    lastBreak().adBreakDone();
    expect(ready).toHaveBeenCalledWith(null);
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    expect(await watchForBonus(5, 0, 0, null)).toBe('unavailable');
    expect(await watchForBonus(5, 0, 0, async () => 'closed')).toBe('closed');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('AdSense banner', () => {
  it('shows nothing until the site is set up', () => {
    const { container } = render(<AdSlot placement="home" />);
    expect(container.innerHTML).toBe('');
    expect(document.querySelector('script[data-adsense]')).toBeNull();
  });
  it('shows one ad, asks for non-personalised ads, and loads Google’s script once', () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456'); vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT_HOME', '1234567890');
    const { container } = render(<><AdSlot placement="home" /><AdSlot placement="online" /></>);
    expect(container.querySelectorAll('ins.adsbygoogle')).toHaveLength(1); // the online slot has no id yet
    expect(container.querySelector('ins')!.getAttribute('data-ad-slot')).toBe('1234567890');
    expect(window.adsbygoogle!.requestNonPersonalizedAds).toBe(1);
    expect(document.querySelectorAll('script[data-adsense]')).toHaveLength(1);
  });
  it('never shows inside the Android app, or in a Wi-Fi hosted copy', () => {
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456'); vi.stubEnv('NEXT_PUBLIC_ADSENSE_SLOT_HOME', '1234567890');
    vi.stubEnv('NEXT_PUBLIC_STATIC_EXPORT', '1');
    expect(render(<AdSlot placement="home" />).container.innerHTML).toBe('');
    cleanup(); vi.stubEnv('NEXT_PUBLIC_STATIC_EXPORT', '');
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true };
    expect(render(<AdSlot placement="home" />).container.innerHTML).toBe('');
  });
  it('serves ads.txt from the client id, and 404s without one', async () => {
    expect((await GET()).status).toBe(404);
    vi.stubEnv('NEXT_PUBLIC_ADSENSE_CLIENT', 'ca-pub-1234567890123456');
    expect(await GET().text()).toBe('google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n');
  });
});

describe('the rewarded ad button', () => {
  const plugin = (event: 'reward' | 'skip') => {
    const handlers: Record<string, () => void> = {}; const prepared: unknown[] = [];
    (window as { Capacitor?: unknown }).Capacitor = { isNativePlatform: () => true, Plugins: { AdMob: {
      prepareRewardVideoAd: async (o: unknown) => { prepared.push(o); },
      addListener: async (e: string, fn: () => void) => { handlers[e] = fn; return { remove: async () => {} }; },
      showRewardVideoAd: async () => { if (event === 'reward') handlers.onRewardedVideoAdReward?.(); },
    } } };
    return prepared;
  };
  const signIn = () => window.localStorage.setItem('lagos-tycoon:auth:v1', JSON.stringify(SIGNED_IN));

  it('falls back to /bonus in a browser', async () => {
    signIn(); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon'); vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', 'wss://rooms.example.workers.dev');
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: 'ads_unavailable' }, 501)));
    expect(await watchForBonus(5)).toBe('unavailable');
  });
  it('shows the ad with the player’s id, then waits until the server has counted it', async () => {
    signIn(); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon'); vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', 'wss://rooms.example.workers.dev');
    const prepared = plugin('reward');
    let polls = 0;
    vi.stubGlobal('fetch', vi.fn(async () => json({ enabled: true, signedIn: true, used: 5, allowed: ++polls < 3 ? 5 : 6, free: 5, resetAt: 0 })));
    expect(await watchForBonus(5, 1, 10)).toBe('ok');
    expect(prepared[0]).toMatchObject({ adId: 'ca-app-pub-3940256099942544/5224354917', ssv: { userId: 'u1' } });
  });
  it('says closed when the ad is skipped, and failed when the server never confirms', async () => {
    signIn(); vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://demo.supabase.co'); vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon'); vi.stubEnv('NEXT_PUBLIC_ROOMS_URL', 'wss://rooms.example.workers.dev');
    vi.stubGlobal('fetch', vi.fn(async () => json({ enabled: true, signedIn: true, used: 5, allowed: 5, free: 5, resetAt: 0 })));
    plugin('skip');
    expect(await watchForBonus(5, 1, 3)).toBe('closed');
    plugin('reward');
    expect(await watchForBonus(5, 1, 3)).toBe('failed');
  });
});
