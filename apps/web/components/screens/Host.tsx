'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { hostKind } from '@/lib/lan';
import type { HostKind } from '@/lib/lan';
import { QR } from '../QR';
import { useT } from '@/lib/use-t';
import { loadNativeOrigin } from '@/lib/native';
import { BackLink } from '../BackLink';

const GAMES = ['whot', 'ludo', 'draughts', 'snakes', 'ayo'] as const;

/** Put a command or address in <code> inside a translated sentence: the sentence carries {cmd}, which we swap for a marker. */
const MARK = '\u0001';
function withCode(text: string, ...codes: string[]) {
  let i = 0;
  return text.split(MARK).flatMap((part, n) => (n === 0 ? [part] : [<code key={n}>{codes[i++] ?? ''}</code>, part]));
}

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <div className="row"><span className="badge">{n}</span><span style={{ flex: 1 }}>{children}</span></div>
);

/** Host on Wi-Fi or hotspot: play with no internet by running the game server on one device in the room. */
export function HostScreen({ kind: forced, origin: forcedOrigin }: { kind?: HostKind; origin?: string }) {
  const t = useT();
  const [kind, setKind] = useState<HostKind | null>(forced ?? null);
  const [origin, setOrigin] = useState(forcedOrigin ?? '');
  /** The game the person came from (`?game=whot`): the room is made, and the QR code opens, in that game. Absent: Lagos Tycoon. */
  const [game, setGame] = useState<string | null>(null);
  useEffect(() => {
    const g = new URLSearchParams(window.location.search).get('game');
    setGame(GAMES.find((x) => x === g) ?? null);
  }, []);
  useEffect(() => {
    if (forced) return;
    setKind(hostKind(window.location.hostname));
    setOrigin(window.location.origin);
    // Inside the Android app the page is on localhost, but friends need the phone's own address.
    let live = true;
    void loadNativeOrigin().then((o) => { if (live && o) { setKind(hostKind(new URL(o).hostname)); setOrigin(o); } });
    return () => { live = false; };
  }, [forced]);

  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{t('home.wifi')}</h1>
      <p>{t('wifi.intro')}</p>

      {kind === 'lan' && (
        <>
          <div className="card" style={{ textAlign: 'center' }}>
            <QR text={game ? `${origin}/online#${game}` : `${origin}/tycoon`} size={170} label={t('wifi.addrAria', { origin })} />
            <p style={{ marginTop: 10 }}>{t('wifi.scan')}</p>
            <b style={{ wordBreak: 'break-all' }}>{origin}</b>
          </div>
          <div className="btns" style={{ flexDirection: 'column' }}>
            <Link href={game ? `/online#${game}` : '/online'} className="btn orange">{t('wifi.create')}</Link>
            <Link href="/join" className="btn ghost" style={{ minHeight: 46 }}>{t('wifi.joinCode')}</Link>
          </div>
        </>
      )}

      {kind === 'loopback' && (
        <div className="card" role="note">
          <b>{t('wifi.localTitle')}</b>
          <p style={{ marginTop: 6 }}>{withCode(t('wifi.localText', { cmd: MARK, example: 'http://192.168.0.12:3000' }), 'npm run host')}</p>
        </div>
      )}

      {kind === 'internet' && (
        <div className="card">
          <b>{t('wifi.noNetTitle')}</b>
          <Step n={1}>{withCode(t('wifi.s1', { cmd: MARK }), 'npm run host')}</Step>
          <Step n={2}>{t('wifi.s2')}</Step>
          <Step n={3}>{t('wifi.s3')}</Step>
          <p className="sub" style={{ marginTop: 8 }}>{t('wifi.noPhone')}</p>
        </div>
      )}

      {kind === 'lan' && (
        <div className="card">
          <b>{t('wifi.friendsTitle')}</b>
          <Step n={1}>{t('wifi.f1')}</Step>
          <Step n={2}>{t('wifi.f2')}</Step>
          <Step n={3}>{t('wifi.f3', { join: t('home.joinQr') })}</Step>
        </div>
      )}

      <div className="btns spacer"><BackLink fallback={game ? `/${game}` : '/tycoon'} className="link">{t('common.back')}</BackLink></div>
    </main>
  );
}
