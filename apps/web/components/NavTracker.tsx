'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { noteScreen } from '@/lib/nav';
import { startAnalytics, trackScreen } from '@/lib/analytics';

/**
 * Counts the screens shown in this tab, so Back knows whether there is an earlier one (see lib/nav.ts), and tells the
 * anonymous usage numbers which screen it is (the path only, never the query: a room code stays on the phone).
 */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => startAnalytics(), []);
  useEffect(() => { noteScreen(); trackScreen(pathname); }, [pathname]);
  return null;
}
