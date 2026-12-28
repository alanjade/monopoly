'use client';

import { AppDownload } from './AppDownload';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { GROUP_COLOR } from '@/lib/geo';
import { newGame } from '@/lib/ludo';
import { loadLudo } from '@/lib/ludo-session';
import { newGame as newDraughts } from '@/lib/draughts';
import { loadDraughts } from '@/lib/draughts-session';
import { loadWhot } from '@/lib/whot-session';
import { loadSession } from '@/lib/session';
import { AdSlot } from './AdSlot';
import { loadSnakes } from '@/lib/snakes-session';
import { useT } from '@/lib/use-t';
import { loadAyo } from './AyoGame';
import { loadTicTacToe } from '@/lib/tictactoe-session';
import { DraughtsBoard } from './DraughtsBoard';
import { AnalyticsPrompt } from './AnalyticsPrompt';
import { LudoBoard } from './LudoBoard';

/** The front door: one tile per game, each in that game's own colours. */
export default function GamePicker() {
  const t = useT();
  const [saved, setSaved] = useState({ tycoon: false, ludo: false, draughts: false, whot: false, ayo: false, snakes: false, tictactoe: false });

  useEffect(() => {
    const s = loadSession();
    setSaved({ tycoon: !!s && s.state.phase !== 'over', ludo: !!loadLudo(), draughts: !!loadDraughts(), whot: !!loadWhot(), ayo: !!loadAyo(), snakes: !!loadSnakes(), tictactoe: !!loadTicTacToe() });
  }, []);

  return (
    <main className="screen picker">
      <h1>{t('picker.title')}</h1>

      <Link href="/whot" className="game-tile whot">
        <span className="tile-cards" aria-hidden="true"><i>●</i><i>▲</i><i>✚</i><i>■</i><i>★</i></span>
        <b>{t('whot.title')}</b>
        <span>{t('home.whotNote')}</span>
        {saved.whot && <em>{t('picker.saved')}</em>}
      </Link>

      <Link href="/tycoon" className="game-tile tycoon">
        <span className="bands" aria-hidden="true">{Object.values(GROUP_COLOR).map((c) => <span key={c} style={{ background: c }} />)}</span>
        <b>Lagos Tycoon</b>
        <span>{t('home.monopolyStyle')}</span>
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

      <Link href="/ayo" className="game-tile draughts">
        <b>{t('ayo.title')}</b>
        <span>{t('home.ayoNote')}</span>
        {saved.ayo && <em>{t('picker.saved')}</em>}
      </Link>
      <Link href="/snakes" className="game-tile ludo">
        <b>{t('snakes.title')}</b>
        <span>{t('snakes.note')}</span>
        {saved.snakes && <em>{t('picker.saved')}</em>}
      </Link>
      <Link href="/tictactoe" className="game-tile draughts">
        <b>{t('ttt.title')}</b>
        <span>{t('ttt.note')}</span>
        {saved.tictactoe && <em>{t('picker.saved')}</em>}
      </Link>
      <AnalyticsPrompt />
      <AdSlot placement="home" />
      <AppDownload />
      <div className="picker-foot">
        <Link href="/profile" className="btn ghost" style={{ minHeight: 44 }}>{t('home.profile')}</Link>
        <Link href="/settings" className="btn ghost" style={{ minHeight: 44 }}>{t('home.settings')}</Link>
      </div>
    </main>
  );
}
