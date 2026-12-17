'use client';

import { useEffect, useRef, useState } from 'react';
import { motionAllowed } from '@/lib/settings';
import { Die } from './Dice';

/**
 * One die. When `rollKey` changes it tumbles for half a second, then settles on `value`. Before the first roll (`value` 0)
 * it shows a blank face. With reduced motion it just shows the new number.
 */
export function RollDie({ value, rollKey, label }: { value: number; rollKey: string | number; label: string }) {
  const [shown, setShown] = useState(value);
  const [rolling, setRolling] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; setShown(value); return; }
    if (!motionAllowed()) { setShown(value); return; }
    setRolling(true);
    const tick = setInterval(() => setShown(1 + Math.floor(Math.random() * 6)), 70);
    const stop = setTimeout(() => { clearInterval(tick); setShown(value); setRolling(false); }, 520);
    return () => { clearInterval(tick); clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rollKey]);

  return <div className={`dice snakes-die${rolling ? ' rolling' : ''}`} role="img" aria-label={label}><Die n={shown} /></div>;
}
