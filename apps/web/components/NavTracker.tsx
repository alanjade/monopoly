'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { startAnalytics, trackScreen } from '@/lib/analytics';

/**
 * Tells the
 * anonymous usage numbers which screen it is (the path only, never the query: a room code stays on the phone).
 */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => startAnalytics(), []);
  useEffect(() => { trackScreen(pathname); }, [pathname]);
  return null;
}
