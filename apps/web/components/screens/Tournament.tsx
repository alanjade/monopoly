'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadAuth } from '@/lib/auth';
import { GAME_NAME_KEY, loadName, roomsUrl } from '@/lib/online';
import { isLocalServer } from '@/lib/lan-ticket';
import { callTournament, cleanTournamentName, fetchTournaments, isTournamentName, myOpenMatch } from '@/lib/tournament';
import type { TournamentAction, TournamentSummary, TournamentView } from '@/lib/tournament';
import { MODES } from '@/lib/draughts';
import type { Mode as DraughtsMode } from '@/lib/draughts';
import { clockText } from '@/lib/countdown';
import { playCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import type { T } from '@/lib/i18n';
import { Alert } from './ui';
import { BackLink } from '@/components/BackLink';

const POLL_MS = 5000;
const MAX_PLAYERS = 16;
type Rounds = NonNullable<TournamentView['rounds']>;

const errorText = (t: T, code: string): string => {
  switch (code) {
    case 'closed': return t('tour.err.closed');
    case 'full': return t('tour.err.full');
    case 'need_players': return t('tour.needPlayers');
    case 'not_allowed': return t('tour.err.not_allowed');
    case 'exists': return t('tour.err.exists');
    case 'sign_in': return t('tour.signinNeeded');
    case 'accounts_off': return t('tour.off');
    default: return t('tour.err.generic');
  }
};

/** "Final", "Semi-final", "Quarter-final", then "Round 1" for the earlier ones. */
function roundLabel(t: T, total: number, i: number): string {
  const left = total - i;
  return left === 1 ? t('tour.final') : left === 2 ? t('tour.semi') : left === 3 ? t('tour.quarter') : t('tour.round', { n: i + 1 });
}

function Bracket({ view, t }: { view: TournamentView; t: T }) {
  const rounds: Rounds = view.rounds ?? [];
  const who = (n: number | null, round: number): string => (n !== null ? view.players[n] ?? '?' : round === 0 ? t('tour.bye') : t('tour.tbd'));
  return (
    <div>
      {rounds.map((round, ri) => (
        <section key={ri} aria-label={roundLabel(t, rounds.length, ri)}>
          <h3>{roundLabel(t, rounds.length, ri)}</h3>
          {round.map((m, mi) => (
            <div key={mi} className="card" data-testid={`match-${ri}-${mi}`}>
              {[0, 1].map((s) => {
                const n = m.players[s] ?? null;
                const won = m.winner !== null && m.winner === n;
                return (
                  <div key={s} className="row" style={{ borderBottom: 0, opacity: m.winner !== null && !won ? 0.55 : 1 }}>
                    <span style={{ flex: 1, fontWeight: won ? 700 : 400 }}>
                      {who(n, ri)}{n !== null && n === view.you ? ` ${t('tour.you')}` : ''}
                    </span>
                    {n !== null && (m.wins[s] ?? 0) > 0 && <b>{m.wins[s]}</b>}
                  </div>
                );
              })}
              {m.room && m.winner === null && (
                <Link href={`/room?code=${m.room}&game=${view.game}`} className="btn orange small" style={{ textDecoration: 'none', textAlign: 'center' }}>{t('tour.play')}</Link>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Last place out: each round's tables with how everyone finished, then the final places. */
function Tables({ view, t }: { view: TournamentView; t: T }) {
  const rounds = view.tables ?? [];
  const name = (n: number | null): string => (n !== null ? view.players[n] ?? '?' : t('tour.tbd'));
  const me = (n: number | null) => (n !== null && n === view.you ? ` ${t('tour.you')}` : '');
  return (
    <div>
      {view.places !== null && view.places.length > 0 && (
        <section aria-label={t('tour.finalPlaces')}>
          <h3>{t('tour.finalPlaces')}</h3>
          <ol className="card" data-testid="places" style={{ margin: 0, paddingLeft: 28 }}>
            {view.places.map((x) => <li key={x.player} style={{ fontWeight: x.place === 1 ? 700 : 400 }}>{t('tour.place', { n: x.place })} · {name(x.player)}{me(x.player)}</li>)}
          </ol>
        </section>
      )}
      {rounds.map((round, ri) => (
        <section key={ri} aria-label={t('tour.round', { n: ri + 1 })}>
          <h3>{ri === rounds.length - 1 && view.champion !== null && round.length === 1 && round[0]!.players.length === 2 ? t('tour.final') : t('tour.round', { n: ri + 1 })}</h3>
          {round.map((x, ti) => (
            <div key={ti} className="card" data-testid={`table-${ri}-${ti}`}>
              {round.length > 1 && <span className="sub">{t('tour.table', { n: ti + 1 })}</span>}
              {(x.ranking ?? x.players).map((n, i) => {
                const out = x.ranking !== null && !x.spare && i === x.ranking.length - 1 && x.ranking.length > 1;
                return (
                  <div key={i} className="row" style={{ borderBottom: 0, opacity: out ? 0.55 : 1 }}>
                    <span style={{ flex: 1, fontWeight: x.ranking !== null && i === 0 ? 700 : 400 }}>{x.ranking !== null ? `${i + 1}. ` : ''}{name(n)}{me(n)}</span>
                    {out && <span className="sub">{t('tour.outMark')}</span>}
                  </div>
                );
              })}
              {x.room && x.ranking === null && (
                <Link href={`/room?code=${x.room}&game=${view.game}`} className="btn orange small" style={{ textDecoration: 'none', textAlign: 'center' }}>{t('tour.play')}</Link>
              )}
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Pick a tournament by name. */
function NamePicker({ t }: { t: T }) {
  const router = useRouter();
  const [raw, setRaw] = useState('');
  const name = cleanTournamentName(raw);
  const [list, setList] = useState<TournamentSummary[] | null>(null);
  useEffect(() => { const c = new AbortController(); void fetchTournaments(c.signal).then(setList); return () => c.abort(); }, []);
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{t('tour.title')}</h1>
      <p>{t('tour.intro')}</p>
      <label className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>{t('tour.nameLabel')}</span>
        <input className="name-input" value={raw} maxLength={32} placeholder="lagos-open" autoCapitalize="none" onChange={(e) => setRaw(e.target.value)} />
        <span className="sub">{t('tour.nameHint')}</span>
      </label>
      {list !== null && (
        <section aria-label={t('tour.listTitle')}>
          <h3>{t('tour.listTitle')}</h3>
          {list.length === 0 && <p className="sub">{t('tour.listNone')}</p>}
          {list.map((x) => (
            <Link key={x.name} href={`/tournament?name=${x.name}`} className="card" style={{ display: 'block', textDecoration: 'none', color: 'inherit' }}>
              <b>{x.title}</b>
              <span className="sub">{t(GAME_NAME_KEY[x.game])} · {t(`tour.state.${x.state}` as const)} · {t('tour.playerCount', { n: x.players })}</span>
            </Link>
          ))}
        </section>
      )}
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <button className="btn orange" disabled={!isTournamentName(name)} onClick={() => router.push(`/tournament?name=${name}`)}>{t('tour.open')}</button>
        <BackLink fallback="/online" className="link">{t('common.back')}</BackLink>
      </div>
    </main>
  );
}

export function TournamentScreen() {
  const t = useT();
  const params = useSearchParams();
  const name = cleanTournamentName(params.get('name') ?? '');
  if (!isTournamentName(name)) return <NamePicker t={t} />;
  return <TournamentPage name={name} />;
}

/** Your match is ready: what to do, and how long you have. The server decides the forfeit; this only counts down to it. */
function ReadyBanner({ room, game, due, skew, table, t }: { room: string; game: string; due: number | null; skew: number; table: boolean; t: T }) {
  const [now, setNow] = useState(() => Date.now() + skew); // the server's time, not the phone's
  useEffect(() => { if (due === null) return; setNow(Date.now() + skew); const id = setInterval(() => setNow(Date.now() + skew), 1000); return () => clearInterval(id); }, [due, skew]);
  return (
    <div className="card" role="status" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <b>{t('tour.ready')}</b>
      {due !== null && <span className="sub">{t(table ? 'tour.readyInTable' : 'tour.readyIn', { time: clockText(Math.max(0, Math.ceil((due - now) / 1000))) })}</span>}
      <Link href={`/room?code=${room}&game=${game}`} className="btn orange" style={{ textDecoration: 'none', textAlign: 'center' }}>{t('tour.play')}</Link>
    </div>
  );
}

function TournamentPage({ name }: { name: string }) {
  const t = useT();
  const [view, setView] = useState<TournamentView | null>(null);
  const [code, setCode] = useState<string | null>(null); // the server's error code when there is no view
  const [canCreate, setCanCreate] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [title, setTitle] = useState('');
  const [game, setGame] = useState<'draughts' | 'whot'>('draughts');
  const [mode, setMode] = useState<DraughtsMode>('classic');

  useEffect(() => { setSignedIn(loadAuth() !== null || isLocalServer(roomsUrl())); }, []); // on a laptop host there are no accounts: every phone has a ticket

  const refresh = useCallback(async () => {
    const r = await callTournament(name);
    if (r.ok) { setView(r.view); setCode(null); } else { setView(null); setCode(r.error); setCanCreate(r.admin === true); }
  }, [name]);

  // Matches move on without anyone pressing anything, so look again every few seconds until there is a champion.
  const finished = view !== null && view.champion !== null;
  useEffect(() => {
    void refresh();
    if (finished) return;
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [refresh, finished]);

  // A match that becomes ready while the page is open: a sound, and the tab's title says so if the player is looking elsewhere.
  const mine = view ? myOpenMatch(view) : null;
  const seenRoom = useRef<string | null | undefined>(undefined); // undefined: nothing loaded yet, so the first sight is not news
  useEffect(() => {
    if (!view) return;
    const was = seenRoom.current; seenRoom.current = mine?.room ?? null;
    if (was !== undefined && mine && mine.room !== was) playCue('cash');
  }, [view, mine?.room]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!mine || mine.due === null) return;
    const title = document.title; document.title = `● ${t('tour.ready')}`;
    return () => { document.title = title; };
  }, [mine?.room, mine?.due === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (action: TournamentAction, body?: Record<string, unknown>) => {
    setBusy(true); setProblem(null);
    const r = await callTournament(name, action, body);
    setBusy(false);
    if (r.ok) { setView(r.view); setCode(null); } else setProblem(errorText(t, r.error));
  };

  const header = (
    <>
      <h1>{view?.title ?? name}</h1>
      {view && <p className="sub">{t(GAME_NAME_KEY[view.game])}{view.game === 'draughts' && view.mode ? ` · ${t(`draughts.mode.${view.mode}` as const)}` : ''}</p>}
    </>
  );
  const back = <BackLink fallback="/tournament" className="link">{t('common.back')}</BackLink>;

  if (!view) {
    if (code === null) return <main className="screen light" style={{ paddingTop: 44 }} aria-busy="true">{header}</main>;
    return (
      <main className="screen light" style={{ paddingTop: 44 }}>
        <h1>{name}</h1>
        <Alert text={problem} />
        {code === 'not_found' ? (
          <>
            <p>{t('tour.notFound')}</p>
            {signedIn && !canCreate ? null : signedIn ? (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <span style={{ fontSize: 14, color: 'var(--muted)' }}>{t('tour.createTitle')}</span>
                  <input className="name-input" value={title} maxLength={40} placeholder="Lagos Open" onChange={(e) => setTitle(e.target.value)} />
                </label>
                <div className="btns" role="group">
                  {(['draughts', 'whot'] as const).map((g) => (
                    <button key={g} className={`btn ${game === g ? 'orange' : 'ghost'} small`} aria-pressed={game === g} onClick={() => setGame(g)}>{t(GAME_NAME_KEY[g])}</button>
                  ))}
                </div>
                {game === 'draughts' && (
                  <div className="btns" role="group" aria-label={t('draughts.mode')}>
                    {(Object.keys(MODES) as DraughtsMode[]).map((m) => <button key={m} className="chip" aria-pressed={mode === m} onClick={() => setMode(m)}>{t(`draughts.mode.${m}` as const)}</button>)}
                  </div>
                )}
                <button className="btn orange" disabled={busy} onClick={() => void act('create', game === 'draughts' ? { title, game, mode } : { title, game })}>{t('tour.create')}</button>
              </div>
            ) : <Link href="/signin" className="btn orange" style={{ textDecoration: 'none', textAlign: 'center' }}>{t('signin.signIn')}</Link>}
          </>
        ) : <p role="alert">{errorText(t, code)}</p>}
        {back}
      </main>
    );
  }

  const started = view.started;
  const joined = view.you !== null;
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      {header}
      <Alert text={problem} />
      {view.champion !== null && (
        <div className="card" role="status"><b>{view.you === view.champion ? t('tour.youWon') : t('tour.champion', { name: view.players[view.champion] ?? '?' })}</b></div>
      )}
      {!started && (
        <>
          <div className="card">
            <b>{t('tour.players', { n: view.players.length, max: MAX_PLAYERS })}</b>
            {view.players.length === 0 && <span className="sub">{t('tour.noPlayers')}</span>}
            {view.players.map((p, i) => <div key={i} className="row" style={{ borderBottom: 0 }}>{p}{i === view.you ? ` ${t('tour.you')}` : ''}</div>)}
          </div>
          <div className="btns spacer" style={{ flexDirection: 'column' }}>
            {signedIn ? (
              joined
                ? <button className="btn ghost" disabled={busy} onClick={() => void act('leave')}>{t('tour.leave')}</button>
                : <button className="btn orange" disabled={busy} onClick={() => void act('join', { name: loadName() })}>{t('tour.join')}</button>
            ) : <Link href="/signin" className="btn orange" style={{ textDecoration: 'none', textAlign: 'center' }}>{t('signin.signIn')}</Link>}
            {signedIn && view.admin === true && <button className="btn ghost" disabled={busy || view.players.length < 2} onClick={() => void act('start')}>{t('tour.start')}</button>}
            {view.admin === true && view.players.length < 2 && <span className="sub">{t('tour.needPlayers')}</span>}
          </div>
        </>
      )}
      {started && mine && view.champion === null && <ReadyBanner room={mine.room} game={view.game} due={mine.due} skew={view.skew ?? 0} table={view.format === 'table'} t={t} />}
      {started && (view.format === 'table' ? <Tables view={view} t={t} /> : <Bracket view={view} t={t} />)}
      <p className="sub">{t(view.game === 'whot' ? 'tour.rulesWhot' : 'tour.rulesDraughts')} {t(view.format === 'table' ? 'tour.rulesMoreWhot' : 'tour.rulesMore')}</p>
      {back}
    </main>
  );
}
