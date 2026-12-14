'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GROUP_COLOR } from '@/lib/geo';
import { SEAT_SETS, newGame } from '@/lib/ludo';
import { loadLudo } from '@/lib/ludo-session';
import { loadSession } from '@/lib/session';
import { useT } from '@/lib/use-t';
import { LudoBoard } from './LudoBoard';

/** The front door: one tile per game, each in that game's own colours. */
export default function GamePicker() {
  const t = useT();
  const [saved, setSaved] = useState({ tycoon: false, ludo: false });

  useEffect(() => {
    const s = loadSession();
    setSaved({ tycoon: !!s && s.state.phase !== 'over', ludo: !!loadLudo() });
  }, []);

  return (
    <main className="screen picker">
      <h1>{t('picker.title')}</h1>

      <Link href="/tycoon" className="game-tile tycoon">
        <span className="bands" aria-hidden="true">{Object.values(GROUP_COLOR).map((c) => <span key={c} style={{ background: c }} />)}</span>
        <b>Lagos Tycoon</b>
        <span>{t('home.tagline')}</span>
        {saved.tycoon && <em>{t('picker.saved')}</em>}
      </Link>

      <Link href="/ludo" className="game-tile ludo">
        <span className="tile-board" aria-hidden="true"><LudoBoard pieces={newGame(4).pieces} seats={[...SEAT_SETS[4]!]} label="" /></span>
        <b>{t('ludo.title')}</b>
        <span>{t('home.ludoNote')}</span>
        {saved.ludo && <em>{t('picker.saved')}</em>}
      </Link>
    </main>
  );
}
