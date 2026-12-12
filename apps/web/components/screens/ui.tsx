import type { ReactNode } from 'react';

export function Screen({ tone, label, wide = false, className, children }: { tone: 'light' | 'dark'; label?: string; wide?: boolean; className?: string; children: ReactNode }) {
  return <main className={`screen ${tone}${wide ? ' wide' : ''}${className ? ` ${className}` : ''}`} aria-label={label}>{children}</main>;
}

export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} aria-hidden="true" />;
}

/** A label on the left, a figure on the right. */
export function Line({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <div className="row"><span style={{ flex: 1 }}>{label}</span><b>{children}</b></div>;
}

export function Alert({ text }: { text: string | null }) {
  return text ? <div className="toast" role="alert">{text}</div> : null;
}
