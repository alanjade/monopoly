'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { noteScreen } from '@/lib/nav';

/** Counts the screens shown in this tab, so Back knows whether there is an earlier one (see lib/nav.ts). */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => { noteScreen(); }, [pathname]);
  return null;
}
