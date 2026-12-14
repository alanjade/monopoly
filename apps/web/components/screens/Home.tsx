'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { GROUP_COLOR, naira } from '@/lib/geo';
import { clearSession, loadSession } from '@/lib/session';
import type { Session } from '@/lib/session';
import { makeT } from '@/lib/i18n';
import type { T } from '@/lib/i18n';
import { useT } from '@/lib/use-t';

const SPLASH_KEY = 'lagos-tycoon:splash-seen';
const SPLASH_MS = 1200;

export function ago(then: number | undefined, now: number, t: T = makeT('en')): string {
  if (!then) return t('saved.phone');
  const m = Math.max(0, Math.round((now - then) / 60000));
  if (m < 1) return t('saved.now');
  if (m < 60) return m === 1 ? t('saved.minute') : t('saved.minutes', { n: m });
  const h = Math.round(m / 60);
  if (h < 24) return h === 1 ? t('saved.hour') : t('saved.hours', { n: h });
  const d = Math.round(h / 24);
  return d === 1 ? t('saved.day') : t('saved.days', { n: d });
}

export function Splash() {
  const t = useT();
  return (
    <main className="screen dark splash" aria-label="Lagos Tycoon" aria-busy="true">
      <div className="bands" aria-hidden="true">{Object.values(GROUP_COLOR).map((c) => <span key={c} style={{ background: c }} />)}</div>
      <h1 className="title-big">Lagos<br />Tycoon</h1>
      <p style={{ fontSize: 16 }}>{t('home.splash')}</p>
      <p className="spacer center">{t('home.loading')}</p>
    </main>
  );
}

export function ResumeScreen({ session, onNew }: { session: Session; onNew: () => void }) {
  const t = useT();
  const { state, seats } = session;
  // "Your cash": the player whose turn it is if human, otherwise the first human.
  const mine = !seats[state.turn]?.bot ? state.turn : seats.findIndex((s) => !s.bot);
  const humans = seats.filter((s) => !s.bot).length;
  return (
    <main className="screen dark" style={{ paddingTop: 44 }}>
      <h1>{t('resume.title')}</h1>
      <p>{ago(session.savedAt, Date.now(), t)}</p>
      <div className="card">
        <div className="row"><span style={{ flex: 1 }}>{t('resume.game')}</span><b>{t('resume.gameValue', { round: state.round, players: seats.length })}</b></div>
        {mine >= 0 && humans < 2 && <div className="row"><span style={{ flex: 1 }}>{t('resume.cash')}</span><b>{naira(state.players[mine]!.cash)}</b></div>}
      </div>
      <div className="spacer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Link href="/play" className="btn orange">{t('resume.resume')}</Link>
        <button className="btn ghost" onClick={onNew}>{t('resume.new')}</button>
      </div>
    </main>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const t = useT();
  const [splash, setSplash] = useState(true);
  const [saved, setSaved] = useState<Session | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    const s = loadSession();
    const live = s && s.state.phase !== 'over' ? s : null;
    setSaved(live);
    let seen = false;
    try { seen = window.sessionStorage.getItem(SPLASH_KEY) === '1'; window.sessionStorage.setItem(SPLASH_KEY, '1'); } catch { /* no storage: show it each time */ }
    if (seen) { setSplash(false); setAsking(!!live); return; }
    const t = setTimeout(() => { setSplash(false); setAsking(!!live); }, SPLASH_MS);
    return () => clearTimeout(t);
  }, []);

  if (splash) return <Splash />;
  if (asking && saved) return <ResumeScreen session={saved} onNew={() => { clearSession(); setSaved(null); setAsking(false); router.push('/setup'); }} />;

  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <div className="bands" aria-hidden="true">
        {Object.values(GROUP_COLOR).map((c) => <span key={c} style={{ background: c }} />)}
      </div>
      <h1 className="title-big">Lagos<br />Tycoon</h1>
      <p style={{ fontSize: 16, marginBottom: 12 }}>{t('home.tagline')}</p>

      {saved && (
        <Link href="/play" className="btn orange stack" style={{ textDecoration: 'none' }}>
          {t('home.continue')}<small>{t('home.continueNote', { round: saved.state.round, players: saved.seats.length })}</small>
        </Link>
      )}
      <Link href="/setup" className="btn stack" style={{ textDecoration: 'none' }}>
        {t('home.pass')}<small>{t('home.passNote')}</small>
      </Link>
      <Link href="/ludo" className="btn stack" style={{ textDecoration: 'none' }}>
        {t('home.ludo')}<small>{t('home.ludoNote')}</small>
      </Link>
      <Link href="/join" className="btn stack" style={{ textDecoration: 'none' }}>
        {t('home.joinQr')}<small>{t('home.joinQrNote')}</small>
      </Link>
      <Link href="/online" className="btn stack" style={{ textDecoration: 'none' }}>
        {t('home.online')}<small>{t('home.onlineNote')}</small>
      </Link>
      <Link href="/host" className="btn stack" style={{ textDecoration: 'none' }}>
        {t('home.wifi')}<small>{t('home.wifiNote')}</small>
      </Link>
      <div className="btns spacer">
        <Link href="/tutorial" className="btn ghost" style={{ minHeight: 44 }}>{t('home.howto')}</Link>
        <Link href="/profile" className="btn ghost" style={{ minHeight: 44 }}>{t('home.profile')}</Link>
        <Link href="/settings" className="btn ghost" style={{ minHeight: 44 }}>{t('home.settings')}</Link>
      </div>
    </main>
  );
}
