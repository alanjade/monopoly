import { freshAuth } from './auth';
import { fetchLimit, requestBonus } from './limits';
import type { ShowAd } from './web-ads';

/**
 * Rewarded ads. Inside the Android app (a Capacitor shell with the AdMob plugin) the "Watch an ad" button shows a real ad.
 * The bonus game itself is granted by the room server when Google confirms the ad (see docs/ads.md), never by the phone.
 * In a browser the ad comes from H5 Games Ads (web-ads.ts) when that is set up; otherwise /bonus answers "not available".
 */
interface AdMobPlugin {
  prepareRewardVideoAd(o: { adId: string; isTesting?: boolean; ssv?: { userId?: string; customData?: string } }): Promise<unknown>;
  showRewardVideoAd(): Promise<unknown>;
  addListener(event: string, fn: (...a: unknown[]) => void): Promise<{ remove: () => Promise<void> }> | { remove: () => Promise<void> };
}
interface CapacitorGlobal { isNativePlatform?: () => boolean; Plugins?: { AdMob?: AdMobPlugin } }
const cap = (): CapacitorGlobal | undefined => (typeof window === 'undefined' ? undefined : (window as unknown as { Capacitor?: CapacitorGlobal }).Capacitor);

/** Google's own test rewarded unit: safe to ship by mistake (it shows test ads and pays nothing). Set the real one in NEXT_PUBLIC_ADMOB_REWARDED_ID. */
const TEST_REWARDED_UNIT = 'ca-app-pub-3940256099942544/5224354917';

/** The app adds this to its user agent (android-app/capacitor.config.json). Pages served by the phone's own server may get no Capacitor bridge, but keep the user agent. */
export const APP_UA = 'DiceNCardsApp';
export const isNativeApp = (): boolean => !!cap()?.isNativePlatform?.() || (typeof navigator !== 'undefined' && navigator.userAgent.includes(APP_UA));
export const rewardedAdAvailable = (): boolean => isNativeApp() && !!cap()?.Plugins?.AdMob;

/** Show one rewarded ad. 'earned' means the player watched it to the end; the server still has to confirm it. */
export async function showRewardedAd(userId: string): Promise<'earned' | 'closed' | 'failed'> {
  const admob = cap()?.Plugins?.AdMob;
  if (!admob) return 'failed';
  let earned = false;
  const subs: { remove: () => Promise<void> }[] = [];
  try {
    // The user id travels through Google to our server, which is how it knows whose bonus to grant.
    await admob.prepareRewardVideoAd({ adId: process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID || TEST_REWARDED_UNIT, ssv: { userId } });
    subs.push(await admob.addListener('onRewardedVideoAdReward', () => { earned = true; }));
    await admob.showRewardVideoAd();
    return earned ? 'earned' : 'closed';
  } catch (e) {
    if (earned) return 'earned';
    // Closing the ad early rejects the show call.
    return (e as { code?: string } | null)?.code === 'REWARDED_AD_CANCELLED' ? 'closed' : 'failed';
  }
  finally { for (const s of subs) await s.remove().catch(() => {}); }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The limit screen's ad button. In the app: show the ad, then wait for the server to count it (Google's call usually lands within a few seconds).
 * 'unavailable': no ads here. 'closed': the ad was skipped. 'failed': something went wrong, or the server never confirmed.
 */
export async function watchForBonus(before: number | undefined, waitMs = 1500, tries = 10, webAd?: ShowAd | null): Promise<'ok' | 'unavailable' | 'closed' | 'failed' | 'cap'> {
  if (!rewardedAdAvailable()) {
    // null: web ads are on, but Google has none to show.
    if (webAd === null) return 'unavailable';
    if (webAd) {
      // Show first: the ad has to start from the tap itself. Unlike the app, the server takes the browser's word for it, up to a daily cap.
      const seen = await webAd();
      if (seen !== 'earned') return seen;
    }
    return requestBonus();
  }
  const auth = await freshAuth();
  if (!auth) return 'failed';
  const shown = await showRewardedAd(auth.userId);
  if (shown === 'closed') return 'closed';
  if (shown === 'failed') return 'failed';
  const base = before ?? (await fetchLimit())?.allowed ?? 0;
  for (let i = 0; i < tries; i++) {
    const now = await fetchLimit();
    if (now && 'allowed' in now && typeof now.allowed === 'number' && now.allowed > base) return 'ok';
    await sleep(waitMs);
  }
  return 'failed';
}
