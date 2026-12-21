'use client';

import Link from 'next/link';
import { useT } from '@/lib/use-t';

/** Opens over a game that has bots in it. While it is open the game's bots wait, so nobody has to rush. */
export function PauseMenu({ onResume, onNew, newLabel }: { onResume: () => void; onNew: () => void; newLabel: string }) {
  const t = useT();
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={t('pause.title')} onKeyDown={(e) => { if (e.key === 'Escape') onResume(); }}>
      <div className="inner">
        <h1>{t('pause.title')}</h1>
        <p>{t('pause.bots')}</p>
        <div className="btns spacer" style={{ flexDirection: 'column' }}>
          <button className="btn orange" autoFocus onClick={onResume}>{t('pause.resume')}</button>
          <button className="btn ghost" onClick={onNew}>{newLabel}</button>
          <Link href="/" className="btn ghost" style={{ minHeight: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('pause.leave')}</Link>
        </div>
      </div>
    </div>
  );
}
