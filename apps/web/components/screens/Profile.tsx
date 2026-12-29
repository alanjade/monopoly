'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PLAYER_COLORS } from '@lagos/engine';
import { AuthError, authConfigured, deleteAccount, loadAuth, signOut } from '@/lib/auth';
import type { Key } from '@/lib/i18n';
import type { AuthSession } from '@/lib/auth';
import { pushSoon, syncProfile } from '@/lib/cloud';
import { duration, loadHistory, statsOf } from '@/lib/history';
import type { Stats } from '@/lib/history';
import { GAME_IDS, NAME_MAX, loadName, loadProfile, saveColor, saveName, sinceLabel, winRate } from '@/lib/profile';
import type { GameId, Profile } from '@/lib/profile';
import { useT } from '@/lib/use-t';
import { BackLink } from '@/components/BackLink';

function Stat({ figure, label }: { figure: string; label: string }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '14px 6px' }}>
      <div style={{ font: '700 26px "Space Grotesk", sans-serif' }}>{figure}</div>
      <p style={{ fontSize: 12 }}>{label}</p>
    </div>
  );
}

/** Tic-tac-toe's strings are under `ttt`; Lagos Tycoon's name is the app's. */
const gameTitle = (id: GameId, t: ReturnType<typeof useT>): string =>
  id === 'tycoon' ? 'Lagos Tycoon' : t((id === 'tictactoe' ? 'ttt.title' : `${id}.title`) as Key);

/** Your recent form, streak and time played, from the games finished on this phone (see lib/history.ts). Nothing here leaves the phone. */
export function StatsCard({ stats }: { stats: Stats }) {
  const t = useT();
  if (stats.total === 0) return null;
  const name = (id: Stats['favourite']): string => (id === null ? '' : gameTitle(id, t));
  return (
    <div className="card" aria-label={t('stats.title')}>
      <b style={{ fontSize: 13 }}>{t('stats.title')}</b>
      <div className="form" role="img" aria-label={t('stats.formAria', { n: stats.form.length })}>
        {stats.form.map((won, i) => <i key={i} className={won ? 'w' : 'l'} title={won ? t('stats.win') : t('stats.loss')}>{won ? 'W' : 'L'}</i>)}
      </div>
      <ul className="stat-lines">
        {stats.streak && stats.streak.n >= 2 && <li><span>{t(stats.streak.won ? 'stats.streakWin' : 'stats.streakLoss')}</span><b>{stats.streak.n}</b></li>}
        {stats.bestWins >= 2 && <li><span>{t('stats.best')}</span><b>{stats.bestWins}</b></li>}
        <li><span>{t('stats.week')}</span><b>{stats.week}</b></li>
        {stats.seconds > 0 && <li><span>{t('stats.time')}</span><b>{duration(stats.seconds)}</b></li>}
        {stats.favourite && <li><span>{t('stats.favourite')}</span><b>{name(stats.favourite)}</b></li>}
        {stats.online > 0 && <li><span>{t('stats.online')}</span><b>{stats.online}</b></li>}
      </ul>
      <p style={{ fontSize: 12, marginTop: 8 }}>{t('stats.note')}</p>
    </div>
  );
}

/** Name, token colour and record, saved on this phone. Wins and games are counted when a game ends. */
export function ProfileScreen() {
  const t = useT();
  const [name, setName] = useState('');
  const [p, setP] = useState<Profile | null>(null);
  const [editing, setEditing] = useState<string | null>(null); // the draft while the name is being edited
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [deleting, setDeleting] = useState<'ask' | 'busy' | null>(null); // Delete account: asked to confirm, or waiting for the server
  const [deleteError, setDeleteError] = useState<Key | null>(null);
  useEffect(() => {
    setName(loadName()); setP(loadProfile()); setAuth(loadAuth()); setStats(statsOf(loadHistory()));
    // Signed in: bring the record up to date with the cloud (a bigger record on another phone shows up here).
    if (loadAuth()) void syncProfile().then((r) => { if (r === 'pulled') { setName(loadName()); setP(loadProfile()); } });
  }, []);
  if (!p) return <main className="screen light" style={{ paddingTop: 44 }} aria-busy="true" />;

  const shown = name.trim() || t('profile.player');
  const commit = () => {
    if (editing === null) return;
    const n = editing.trim().slice(0, NAME_MAX);
    if (n) { saveName(n); setName(n); pushSoon(); }
    setEditing(null);
  };
  const since = sinceLabel(p.since);

  return (
    <main className="screen light" style={{ paddingTop: 44 }} aria-label={t('profile.aria')}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 10 }}>
        <span className="dot" aria-hidden="true" style={{ width: 64, height: 64, background: p.color }} />
        <div>
          <h1>{shown}</h1>
          <p>{since ? t('profile.since', { date: since }) : t('profile.new')}</p>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }} aria-label={t('profile.record')}>
        <Stat figure={String(p.games)} label={t('profile.games')} />
        <Stat figure={String(p.wins)} label={t('profile.wins')} />
        <Stat figure={`${winRate(p)}%`} label={t('profile.rate')} />
      </div>

      {stats && <StatsCard stats={stats} />}

      {GAME_IDS.some((id) => p.by[id]) && (
        <div className="card" aria-label={t('profile.byGame')}>
          <b style={{ fontSize: 13 }}>{t('profile.byGame')}</b>
          <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {GAME_IDS.filter((id) => p.by[id]).map((id) => (
              <li key={id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 14 }}>
                <span>{gameTitle(id, t)}</span>
                <span>{t('profile.gameLine', { wins: p.by[id]!.wins, games: p.by[id]!.games })}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <b style={{ fontSize: 13 }}>{t('profile.token')}</b>
        <div role="radiogroup" aria-label={t('profile.tokenAria')} style={{ display: 'flex', gap: 12, marginTop: 10, flexWrap: 'wrap' }}>
          {PLAYER_COLORS.map((c) => (
            <button key={c} role="radio" aria-checked={p.color === c} aria-label={t(`color.${c}` as Key)}
              className="dot" onClick={() => { setP(saveColor(c)); pushSoon(); }}
              style={{ width: 40, height: 40, background: c, padding: 0, boxShadow: p.color === c ? '0 0 0 3px var(--ink)' : undefined }} />
          ))}
        </div>
        <p style={{ fontSize: 12, marginTop: 10 }}>{t('profile.tokenNote')}</p>
      </div>

      {!authConfigured() && <p style={{ fontSize: 12 }}>{t('profile.savedHere')}</p>}
      {authConfigured() && (auth
        ? (
          <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ flex: 1, fontSize: 13 }}>{t('profile.signedInAs')} <b>{auth.email}</b>. {t('profile.keptOnline')}</span>
            <button className="btn ghost" style={{ minHeight: 40, width: 'auto', padding: '0 14px' }} onClick={() => { void signOut(); setAuth(null); }}>{t('profile.signOut')}</button>
          </div>
        )
        : <Link href="/signin" className="btn ghost">{t('profile.saveProgress')}</Link>)}
      {authConfigured() && auth && (deleting === null
        ? <button className="link" style={{ alignSelf: 'center', background: 'none', border: 0, color: '#D9342B', fontSize: 13, padding: 8, cursor: 'pointer' }} onClick={() => { setDeleteError(null); setDeleting('ask'); }}>{t('profile.delete')}</button>
        : (
          <div className="card" role="alertdialog" aria-label={t('profile.delete')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13 }}>{t('profile.deleteWarn')}</span>
            {deleteError && <span role="alert" style={{ fontSize: 13, color: '#D9342B' }}>{t(deleteError)}</span>}
            <div className="btns">
              <button className="btn ghost" disabled={deleting === 'busy'} onClick={() => setDeleting(null)}>{t('common.cancel')}</button>
              <button className="btn" disabled={deleting === 'busy'} style={{ background: '#D9342B', color: '#fff' }}
                onClick={() => {
                  setDeleting('busy'); setDeleteError(null);
                  deleteAccount().then(() => { setAuth(null); setDeleting(null); }, (e: unknown) => { setDeleteError(e instanceof AuthError ? e.key : 'auth.failed'); setDeleting('ask'); });
                }}>{t('profile.deleteConfirm')}</button>
            </div>
          </div>
        ))}

      {editing === null ? (
        <div className="btns spacer">
          <BackLink fallback="/" className="btn ghost">{t('common.back')}</BackLink>
          <button className="btn orange" onClick={() => setEditing(name)}>{t('profile.editName')}</button>
        </div>
      ) : (
        <div className="spacer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <label className="card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontSize: 14, color: 'var(--muted)' }}>{t('profile.yourName')}</span>
            <input className="name-input" autoFocus value={editing} maxLength={NAME_MAX} autoComplete="nickname"
              onChange={(e) => setEditing(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') commit(); }} />
          </label>
          <div className="btns">
            <button className="btn ghost" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
            <button className="btn orange" onClick={commit} disabled={!editing.trim()}>{t('common.save')}</button>
          </div>
        </div>
      )}
    </main>
  );
}
