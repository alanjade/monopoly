'use client';

import { useEffect, useRef } from 'react';
import { isNativeApp } from '@/lib/ads';
import { adsenseClient, loadAdsense } from '@/lib/adsense';

/**
 * A Google AdSense banner for the menu screens (never during a game). It shows nothing until the site is set up:
 * NEXT_PUBLIC_ADSENSE_CLIENT (ca-pub-...) and the slot id for that spot. It never shows in the Android app (AdSense is for websites)
 * or in a Wi-Fi hosted copy. Ads are non-personalised, because the app has no consent banner yet (see docs/ads.md).
 */
export type Placement = 'home' | 'online';

interface Adsbygoogle extends Array<unknown> { requestNonPersonalizedAds?: number }
declare global { interface Window { adsbygoogle?: Adsbygoogle } }

/** Next only fills in process.env.NEXT_PUBLIC_X when it is written out in full, so each one is spelled out here. */
function slotFor(p: Placement): string {
  return (p === 'home' ? process.env.NEXT_PUBLIC_ADSENSE_SLOT_HOME : process.env.NEXT_PUBLIC_ADSENSE_SLOT_ONLINE) ?? '';
}

export function AdSlot({ placement }: { placement: Placement }) {
  const client = adsenseClient(); const slot = slotFor(placement);
  const pushed = useRef(false);
  const on = !!client && /^\d{6,20}$/.test(slot);
  useEffect(() => {
    if (!on || pushed.current || isNativeApp()) return;
    pushed.current = true;
    loadAdsense(client);
    try { const q = (window.adsbygoogle = window.adsbygoogle ?? []); q.requestNonPersonalizedAds = 1; q.push({}); } catch { /* the ad just does not show */ }
  }, [on, client]);
  if (!on || (typeof window !== 'undefined' && isNativeApp())) return null;
  return (
    <aside className="ad-slot" aria-label="Advertisement" style={{ minHeight: 60, margin: '12px 0', textAlign: 'center' }}>
      <ins className="adsbygoogle" style={{ display: 'block' }} data-ad-client={client} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" />
    </aside>
  );
}
