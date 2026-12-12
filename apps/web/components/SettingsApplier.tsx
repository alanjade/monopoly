'use client';

import { useEffect } from 'react';
import { applySettings, loadSettings } from '@/lib/settings';
import { loadNativeOrigin } from '@/lib/native';

/** Puts the saved text size and motion choice on the page as soon as any screen loads. */
export function SettingsApplier() {
  useEffect(() => { applySettings(loadSettings()); void loadNativeOrigin(); }, []); // the second call keeps the phone address a launcher passed in, on whichever screen loads first
  return null;
}
