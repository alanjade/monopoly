import { isNativeApp } from './ads';
import { adsenseClient, loadAdsense } from './adsense';
import { holdMusic } from './music';

/**
 * A rewarded ad on the website, through Google's H5 Games Ads (the Ad Placement API). Off unless the site has an AdSense id and
 * NEXT_PUBLIC_WEB_REWARDED=1, which is for after Google approves the site for H5 Games Ads (docs/ads.md). The app uses AdMob instead.
 */
export type ShowAd = () => Promise<'earned' | 'closed' | 'failed'>;

export const webRewardOn = (): boolean => process.env.NEXT_PUBLIC_WEB_REWARDED === '1' && !!adsenseClient() && !isNativeApp();

/** How long to wait for Google to offer an ad before saying there is none. */
export const AD_WAIT_MS = 8000;

/**
 * Ask for an ad before the player taps, because Google only says whether one exists by handing over the function that shows it.
 * `onReady` gets that function, or null when there is no ad. It must be called straight from the tap.
 */
export function prepareWebReward(onReady: (show: ShowAd | null) => void): () => void {
  let live = true;
  let offered = false;
  let outcome: 'earned' | 'closed' | 'failed' = 'failed';
  let done: ((r: typeof outcome) => void) | null = null;
  const none = () => { if (live && !offered) { offered = true; onReady(null); } };
  const timer = setTimeout(none, AD_WAIT_MS);
  const script = loadAdsense(adsenseClient());
  script.addEventListener('error', () => { script.remove(); none(); });
  const queue = (window.adsbygoogle = window.adsbygoogle ?? []);
  queue.requestNonPersonalizedAds = 1;
  queue.push({ preloadAdBreaks: 'on' });
  queue.push({
    type: 'reward',
    name: 'bonus-game',
    beforeReward: (showAd: () => void) => {
      if (!live || offered) return;
      offered = true; clearTimeout(timer);
      onReady(() => new Promise((resolve) => { done = resolve; showAd(); }));
    },
    beforeAd: () => holdMusic(true),
    afterAd: () => holdMusic(false),
    adViewed: () => { outcome = 'earned'; },
    adDismissed: () => { outcome = 'closed'; },
    // Always called last, ad or no ad.
    adBreakDone: () => { clearTimeout(timer); if (done) done(outcome); else none(); },
  });
  return () => { live = false; clearTimeout(timer); };
}
