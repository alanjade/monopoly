'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { applySettings, loadSettings } from '@/lib/settings';
import { loadNativeOrigin } from '@/lib/native';
import { WIFI_KEY } from '@/lib/rooms-url';

/** The screens a Wi-Fi visit moves through; going anywhere else ends it, so "Play online" means online again. */
const WIFI_SCREENS = ['/host', '/online', '/join', '/room'];

/** Puts the saved text size and motion choice on the page as soon as any screen loads. */
export function SettingsApplier() {
  const path = usePathname();
  useEffect(() => { applySettings(loadSettings()); void loadNativeOrigin(); }, []); // the second call keeps the phone address a launcher passed in, on whichever screen loads first
  useEffect(() => {
    if (!path || WIFI_SCREENS.includes(path.replace(/(.)\/$/, '$1'))) return;
    try { sessionStorage.removeItem(WIFI_KEY); } catch { /* storage off */ }
  }, [path]);
  return null;
}
