'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GROUP_COLOR } from '@/lib/geo';
import { newGame } from '@/lib/ludo';
import { loadLudo } from '@/lib/ludo-session';
import { newGame as newDraughts } from '@/lib/draughts';
import { loadDraughts } from '@/lib/draughts-session';
import { loadWhot } from '@/lib/whot-session';
import { loadSession } from '@/lib/session';
import { loadName, loadProfile } from '@/lib/profile';
import type { Profile } from '@/lib/profile';
import { useT } from '@/lib/use-t';
import { DraughtsBoard } from './DraughtsBoard';
import { LudoBoard } from './LudoBoard';

/** The front door: one tile per game, each in that game's own colours. */
export default function GamePicker() {
  const t = useT();
  const [saved, setSaved] = useState({ tycoon: false, ludo: false, draughts: false, whot: false });
  const [me, setMe] = useState<{ name: string; profile: Profile } | null>(null);

  useEffect(() => {
    const s = loadSession();
    setSaved({ tycoon: !!s && s.state.phase !== 'over', ludo: !!loadLudo(), draughts: !!loadDraughts(), whot: !!loadWhot() });
    setMe({ name: loadName().trim(), profile: loadProfile() });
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
        <span className="tile-board" aria-hidden="true"><LudoBoard pieces={newGame(4).pieces} seats={newGame(4).seats} label="" /></span>
        <b>{t('ludo.title')}</b>
        <span>{t('home.ludoNote')}</span>
        {saved.ludo && <em>{t('picker.saved')}</em>}
      </Link>

      <Link href="/draughts" className="game-tile draughts">
        <span className="tile-board" aria-hidden="true"><DraughtsBoard g={newDraughts()} label="" pieceLabel={() => ''} targetLabel={() => ''} /></span>
        <b>{t('draughts.title')}</b>
        <span>{t('home.draughtsNote')}</span>
        {saved.draughts && <em>{t('picker.saved')}</em>}
      </Link>

      <Link href="/whot" className="game-tile whot">
        <span className="tile-cards" aria-hidden="true"><i>●</i><i>▲</i><i>✚</i><i>■</i><i>★</i></span>
        <b>{t('whot.title')}</b>
        <span>{t('home.whotNote')}</span>
        {saved.whot && <em>{t('picker.saved')}</em>}
      </Link>

      {/* The profile belongs to every game, so it is reachable from here, not from inside one game. */}
      <div className="picker-foot">
        <Link href="/profile" className="profile-chip" aria-label={t('home.profile')}>
          <span className="dot" aria-hidden="true" style={{ width: 32, height: 32, background: me?.profile.color ?? 'var(--sage)' }} />
          <span style={{ flex: 1 }}>
            <b>{me?.name || t('profile.player')}</b>
            {me && <small>{t('profile.games')}: {me.profile.games} · {t('profile.wins')}: {me.profile.wins}</small>}
          </span>
          <span aria-hidden="true">›</span>
        </Link>
        <Link href="/settings" className="btn ghost" style={{ minHeight: 44 }}>{t('home.settings')}</Link>
      </div>
    </main>
  );
}
