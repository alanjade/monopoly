'use client';

import { useEffect, useState } from 'react';
import { apkUrl, canOfferApk } from '@/lib/apk-link';
import { useT } from '@/lib/use-t';

/** "Get the Android app" on the website. Renders nothing inside the app, in an installed web app, or on an iPhone or iPad. */
export function AppDownload() {
  const t = useT();
  const [show, setShow] = useState(false);
  useEffect(() => { setShow(canOfferApk(window as unknown as Parameters<typeof canOfferApk>[0])); }, []);
  if (!show) return null;
  return <a className="app-download" href={apkUrl()} download rel="noopener">{t('home.getApp')}</a>;
}
