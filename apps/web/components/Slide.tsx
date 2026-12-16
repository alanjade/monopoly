'use client';

import { useLayoutEffect, useRef } from 'react';
import { motionAllowed } from '@/lib/settings';

/** Ease-out, close to the cubic-bezier(.3, .7, .3, 1) the pieces used to slide with. */
const ease = (t: number): number => 1 - Math.pow(1 - t, 3);

/**
 * A group that glides to (x, y) in the board's own units whenever they change, and sits there when they do not.
 *
 * The glide is a plain SVG `transform` attribute, set a frame at a time. A CSS transition on the same property turns the
 * moving piece into a layer of its own, and on some phones and desktops that layer is drawn many times too large (a giant
 * black disc over the board). An attribute never makes a layer. React does not manage the attribute, so a re-render in
 * the middle of a glide cannot snap the piece to its destination.
 */
export function Slide({ x, y, ms = 300, children, ...rest }: { x: number; y: number; ms?: number; children?: React.ReactNode } & Omit<React.SVGProps<SVGGElement>, 'transform' | 'x' | 'y'>) {
  const ref = useRef<SVGGElement>(null);
  const at = useRef<{ x: number; y: number } | null>(null);
  const frame = useRef(0);

  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    const put = (px: number, py: number) => { at.current = { x: px, y: py }; g.setAttribute('transform', `translate(${px} ${py})`); };
    cancelAnimationFrame(frame.current);
    const from = at.current;
    if (!from || (from.x === x && from.y === y) || !motionAllowed() || typeof requestAnimationFrame !== 'function') { put(x, y); return; }
    const start = performance.now();
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / ms);
      put(from.x + (x - from.x) * ease(k), from.y + (y - from.y) * ease(k));
      if (k < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame.current);
  }, [x, y, ms]);

  return <g ref={ref} {...rest}>{children}</g>;
}
