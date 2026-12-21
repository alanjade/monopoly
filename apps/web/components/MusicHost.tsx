'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { loadSettings } from '@/lib/settings';
import { holdMusic, startMusic, stopMusic } from '@/lib/music';

/** The screens where a game is played, or about to be. */
const GAME_ROUTES = ['/play', '/draughts', '/ludo', '/whot', '/snakes', '/ayo', '/room'];

/** Plays the background music on game screens while the Music setting is on. Renders nothing. */
export function MusicHost() {
  const path = usePathname() ?? '';
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(loadSettings().music);
    read();
    window.addEventListener('lagos-settings', read);
    return () => window.removeEventListener('lagos-settings', read);
  }, []);
  const inGame = GAME_ROUTES.some((r) => path === r || path.startsWith(`${r}/`));
  useEffect(() => {
    if (!on || !inGame) return;
    startMusic();
    const visibility = () => holdMusic(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('visibilitychange', visibility); stopMusic(); };
  }, [on, inGame]);
  return null;
}
