'use client';
import Link from 'next/link';
import { canGoBack } from '@/lib/nav';

/**
 * Back: returns to the screen the person came from. `fallback` is where it leads when there is no earlier screen (and the link
 * the page carries, so it still works without script, in a new tab, and for screen readers).
 */
export function BackLink({ fallback, className, style, children }: { fallback: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return (
    <Link
      href={fallback}
      className={className}
      style={style}
      onClick={(e) => {
        // A modified click (new tab, new window) keeps its normal meaning.
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        if (canGoBack()) { e.preventDefault(); window.history.back(); }
      }}
    >{children}</Link>
  );
}
