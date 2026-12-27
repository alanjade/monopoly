/** Loads Google's ad script once for the page. `NEXT_PUBLIC_ADSENSE_TEST=1` asks H5 Games Ads for test ads. */
export function loadAdsense(client: string): HTMLScriptElement {
  const old = document.querySelector<HTMLScriptElement>('script[data-adsense]');
  if (old) return old;
  const s = document.createElement('script');
  s.async = true; s.crossOrigin = 'anonymous'; s.dataset.adsense = '1';
  if (process.env.NEXT_PUBLIC_ADSENSE_TEST === '1') s.setAttribute('data-adbreak-test', 'on');
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
  document.head.appendChild(s);
  return s;
}

/** The AdSense publisher id (ca-pub-...), or '' when ads are not set up. Not for the Wi-Fi hosted copy, which is not the registered site. */
export const adsenseClient = (): string => {
  const c = (process.env.NEXT_PUBLIC_ADSENSE_CLIENT ?? '').trim();
  return /^ca-pub-\d{8,20}$/.test(c) && process.env.NEXT_PUBLIC_STATIC_EXPORT !== '1' ? c : '';
};

/**
 * The Google publisher number that AdMob and AdSense share (a Google account has one). Taken from the AdSense client (ca-pub-N), or else
 * from the AdMob rewarded ad unit id (ca-app-pub-N/M). '' when neither is set, and in the Wi-Fi hosted copy, which is not the registered site.
 */
export const googlePublisher = (): string => {
  if (process.env.NEXT_PUBLIC_STATIC_EXPORT === '1') return '';
  const client = adsenseClient();
  if (client) return client.slice('ca-pub-'.length);
  const unit = /^ca-app-pub-(\d{8,20})\//.exec((process.env.NEXT_PUBLIC_ADMOB_REWARDED_ID ?? '').trim());
  return unit ? unit[1]! : '';
};
