'use client';

import { useEffect } from 'react';

/** Registers the service worker (public/sw.js) so the site opens and plays on one phone with no internet. */
export function OfflineReady() {
  useEffect(() => {
    // Not in development (it would serve stale code), and not when a phone or laptop is hosting on port 8787:
    // that copy comes from the host itself, and an old cache there would outlive an app update.
    if (process.env.NODE_ENV !== 'production' || window.location.port === '8787') return;
    if (!('serviceWorker' in navigator)) return; // includes plain http on a local address
    void navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID}`).catch(() => { /* the site still works online */ });
  }, []);
  return null;
}
