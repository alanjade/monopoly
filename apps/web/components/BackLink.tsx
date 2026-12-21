'use client';
import Link from 'next/link';

/** Back: a plain link to the page that leads to this screen (`fallback`), never to whatever was loaded before. */
export function BackLink({ fallback, className, style, children }: { fallback: string; className?: string; style?: React.CSSProperties; children: React.ReactNode }) {
  return <Link href={fallback} className={className} style={style}>{children}</Link>;
}
