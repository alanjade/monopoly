'use client';

import { useEffect, useState } from 'react';
import { loadSettings } from '@/lib/settings';
import { holdMusic, startMusic, stopMusic } from '@/lib/music';

/** Plays the background music on every screen while the Music setting is on. Renders nothing. */
export function MusicHost() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const read = () => setOn(loadSettings().music);
    read();
    window.addEventListener('lagos-settings', read);
    return () => window.removeEventListener('lagos-settings', read);
  }, []);
  useEffect(() => {
    if (!on) return;
    startMusic();
    const visibility = () => holdMusic(document.hidden);
    document.addEventListener('visibilitychange', visibility);
    return () => { document.removeEventListener('visibilitychange', visibility); stopMusic(); };
  }, [on]);
  return null;
}
