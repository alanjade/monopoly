'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { MODES } from '@/lib/draughts';
import type { Mode as DraughtsMode } from '@/lib/draughts';
import { ruleLines } from '../DraughtsGame';
import { tictactoe } from '@lagos/engine';
import type { GameOptions, LobbySetup, PublicLobby, PublicRoom } from '@lagos/engine';
import { naira } from '@/lib/geo';
import { loadSettings } from '@/lib/settings';
import { TURN_CHOICES, turnLabel } from '@/lib/countdown';
import { CODE_LENGTH, GAME_NAME_KEY, cleanCode, codeFromScan, fetchPublicRooms, isCode, joinLink, loadName, makeCode, saveName } from '@/lib/online';
import { track, usageGame } from '@/lib/analytics';
import type { GameKind, RoomError } from '@/lib/online';
import { gameHome, joinBack, joinPath, onlineHome } from '@/lib/paths';
import { roomErrorText } from '@/lib/errors';
import { MODES as LUDO_MODES } from '@/lib/ludo';
import type { Mode } from '@/lib/ludo';
import { CLASSIC } from '@/lib/whot';
import type { WhotRules } from '@/lib/whot';
import { RuleSwitches, houseRuleLines } from '../WhotTable';
import { ELIMINATION_MIN_PLAYERS } from '@/lib/whot';
import { QR } from '../QR';
import { Alert } from './ui';
import { useT } from '@/lib/use-t';
import { fetchLimit, waitText } from '@/lib/limits';
import { onWifi } from '@/lib/rooms-url';
import { watchForBonus } from '@/lib/ads';
import { prepareWebReward, webRewardOn } from '@/lib/web-ads';
import type { ShowAd } from '@/lib/web-ads';
import type { LimitStatus } from '@/lib/limits';
import type { LimitInfo } from '@lagos/engine';
import { TokenBadge } from '../TokenIcon';
import { RULES } from '../AyoGame';
import { RULES as SNAKES_RULES } from '../SnakesGame';
import { BackLink } from '@/components/BackLink';
import { AdSlot } from '@/components/AdSlot';

const CASH = [1000, 1500, 2500];
const NAME_MAX = 14;
const DEFAULT_SETUP: LobbySetup = { startCash: 1500, jackpot: false, auctionOnDecline: true, buildEvenly: true, turnSeconds: 0, mode: 'naija' };

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const t = useT();
  return (
    <label className="card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 14, color: 'var(--muted)' }}>{t('profile.yourName')}</span>
      <input className="name-input" value={value} maxLength={NAME_MAX} placeholder="Tunde" autoComplete="nickname" onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

/** The saved player name, kept between visits. */
export function useName(): [string, (v: string) => void] {
  const [name, setName] = useState('');
  useEffect(() => setName(loadName()), []);
  return [name, (v) => { setName(v); saveName(v); }];
}

export function OnlineScreen() {
  const router = useRouter();
  const t = useT();
  const [name, setName] = useName();
  const [listed, setListed] = useState(false);
  const [game, setGame] = useState<GameKind>('monopoly');
  useEffect(() => { if (window.location.hash === '#ludo') setGame('ludo'); else if (window.location.hash === '#draughts') setGame('draughts'); else if (window.location.hash === '#whot') setGame('whot'); else if (window.location.hash === '#ayo') setGame('ayo'); else if (window.location.hash === '#snakes') setGame('snakes'); else if (window.location.hash === '#tictactoe') setGame('tictactoe'); }, []);
  // Reached from the Wi-Fi host screen, the same screen makes a local room, so it must not call itself "online".
  const [wifi, setWifi] = useState(false);
  useEffect(() => { setWifi(onWifi()); }, []);
  const [left, setLeft] = useState<LimitStatus | null>(null);
  useEffect(() => { void fetchLimit().then(setLeft); }, []);
  const create = () => {
    saveName(name.trim());
    router.push(`/room?code=${makeCode()}&new=1${listed ? '&public=1' : ''}${game !== 'monopoly' ? `&game=${game}` : ''}`);
  };
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{wifi ? t('home.wifi') : t('online.title')}</h1>
      <p>{wifi ? t('wifi.intro') : t('online.intro')}</p>
      {left?.enabled && left.signedIn && left.allowed !== undefined && <p style={{ fontSize: 13 }} aria-live="polite">{t('limit.left', { left: Math.max(0, left.allowed - (left.used ?? 0)), free: left.free })}</p>}
      <NameField value={name} onChange={setName} />
      <div className="btns" role="group" aria-label={t('online.game')}>
        <button className="chip" aria-pressed={game === 'monopoly'} onClick={() => setGame('monopoly')}>{t('online.gameMonopoly')}</button>
        <button className="chip" aria-pressed={game === 'ludo'} onClick={() => setGame('ludo')}>{t('online.gameLudo')}</button>
        <button className="chip" aria-pressed={game === 'draughts'} onClick={() => setGame('draughts')}>{t('online.gameDraughts')}</button>
        <button className="chip" aria-pressed={game === 'whot'} onClick={() => setGame('whot')}>{t('online.gameWhot')}</button>
        <button className="chip" aria-pressed={game === 'ayo'} onClick={() => setGame('ayo')}>{t('online.gameAyo')}</button>
        <button className="chip" aria-pressed={game === 'snakes'} onClick={() => setGame('snakes')}>{t('online.gameSnakes')}</button>
        <button className="chip" aria-pressed={game === 'tictactoe'} onClick={() => setGame('tictactoe')}>{t('online.gameTictactoe')}</button>
      </div>
      <div className="card">
        <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('online.listed')}<span className="sub">{t('online.listedNote')}</span></span>
          <button className="toggle" role="switch" aria-checked={listed} aria-label={t('online.listed')} onClick={() => setListed(!listed)} />
        </div>
      </div>
      <AdSlot placement="online" />
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <button className="btn orange" onClick={create}>{t('online.create')}</button>
        <Link href={joinPath(game)} className="btn ghost" style={{ minHeight: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('online.joinCode')}</Link>
        {(game === 'draughts' || game === 'whot') && <Link href="/tournament" className="link">{t('tour.link')}</Link>}
        <BackLink fallback={gameHome(game)} className="link">{t('common.back')}</BackLink>
      </div>
    </main>
  );
}

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorCtor = new (o: { formats: string[] }) => Detector;

/** The browser's own QR reader where it has one; Android's WebView (the app) does not, so jsQR reads the frames there. */
async function makeDetector(): Promise<Detector> {
  const Native = (window as unknown as { BarcodeDetector?: DetectorCtor }).BarcodeDetector;
  if (Native) return new Native({ formats: ['qr_code'] });
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  return {
    detect: async (v) => {
      // A smaller copy of the frame is plenty for a QR code and much quicker to read.
      const k = Math.min(1, 640 / (v.videoWidth || 1));
      const w = Math.round(v.videoWidth * k), h = Math.round(v.videoHeight * k);
      if (!w || !h) return [];
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(v, 0, 0, w, h);
      const hit = jsQR(ctx.getImageData(0, 0, w, h).data, w, h);
      return hit ? [{ rawValue: hit.data }] : [];
    },
  };
}

/** Camera preview that looks for a QR code. The camera only starts when the player taps the button. */
function Scanner({ onCode }: { onCode: (code: string) => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  useEffect(() => { setSupported(!!navigator.mediaDevices?.getUserMedia); }, []);

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let dead = false;
    (async () => {
      try {
        // The camera first: this is what makes the phone ask for permission.
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (dead || !video.current) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const det = await makeDetector();
        if (dead) return;
        timer = setInterval(async () => {
          try {
            const hits = await det.detect(video.current!);
            for (const h of hits) { const c = codeFromScan(h.rawValue); if (c) { onCode(c); return; } }
          } catch { /* a frame failed: try the next one */ }
        }, 400);
      } catch {
        setNote(t('scan.noCamera'));
        setOn(false);
      }
    })();
    return () => { dead = true; if (timer) clearInterval(timer); stream?.getTracks().forEach((t) => t.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, onCode]);

  return (
    <div style={{ height: 260, borderRadius: 20, background: '#14201A', position: 'relative', display: 'grid', placeItems: 'center', overflow: 'hidden', flex: 'none' }}>
      <video ref={video} muted playsInline aria-label={t('scan.preview')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: on ? 'block' : 'none' }} />
      {on && <div style={{ width: 170, height: 170, border: '3px dashed #F2C230', borderRadius: 16, position: 'relative' }} aria-hidden="true" />}
      {!on && (
        <div style={{ textAlign: 'center', padding: 16, color: '#B9CDB8', fontSize: 13, display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'center' }}>
          {supported
            ? <button className="btn orange small" onClick={() => { setNote(null); setOn(true); }}>{t('scan.start')}</button>
            : <span>{t('scan.unsupported')}</span>}
          {note && <span role="alert">{note}</span>}
        </div>
      )}
      {on && <span style={{ position: 'absolute', bottom: 12, color: '#B9CDB8', fontSize: 13 }}>{t('scan.looking')}</span>}
    </div>
  );
}

/** Open public rooms, refreshed every few seconds while the screen is up (every 30 s with Data saver; never while the tab is hidden). Shows nothing at all when there are none. */
export function PublicRooms({ onJoin }: { onJoin: (code: string) => void }) {
  const t = useT();
  const [rooms, setRooms] = useState<PublicRoom[] | null>(null);
  useEffect(() => {
    const ctl = new AbortController();
    const load = () => { if (document.hidden) return; void fetchPublicRooms(ctl.signal).then((r) => { if (!ctl.signal.aborted) setRooms(r); }); };
    load();
    const t = setInterval(load, loadSettings().dataSaver ? 30000 : 5000);
    return () => { ctl.abort(); clearInterval(t); };
  }, []);
  if (!rooms || rooms.length === 0) return null;
  return (
    <section aria-label={t('rooms.open')}>
      <b style={{ fontSize: 13 }}>{t('rooms.open')}</b>
      <div className="card">
        {rooms.map((r) => (
          <div className="row" key={r.code}>
            <span style={{ flex: 1, fontSize: 15 }}>{r.game === 'ludo' ? `${t('online.gameLudo')} · ` : r.game === 'draughts' ? `${t('online.gameDraughts')} · ` : r.game === 'whot' ? `${t('online.gameWhot')} · ` : r.game === 'ayo' ? `${t('online.gameAyo')} · ` : r.game === 'snakes' ? `${t('online.gameSnakes')} · ` : r.game === 'tictactoe' ? `${t('online.gameTictactoe')} · ` : ''}{t('rooms.of', { host: r.host })}<span className="sub">{t('rooms.count', { players: r.players, max: r.max })}</span></span>
            <button className="btn orange small" onClick={() => onJoin(r.code)}>{t('rooms.join')}</button>
          </div>
        ))}
      </div>
    </section>
  );
}

export function JoinScreen({ initialCode = '', game = null, from = null }: { initialCode?: string; game?: GameKind | null; from?: string | null }) {
  const router = useRouter();
  const t = useT();
  const [name, setName] = useName();
  const [code, setCode] = useState(cleanCode(initialCode));
  const go = (c: string) => { saveName(name.trim()); router.push(`/room?code=${c}${game && game !== 'monopoly' ? `&game=${game}` : ''}`); };
  const chars = code.padEnd(CODE_LENGTH, '_').split('');
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{game ? t('join.titleGame', { game: t(GAME_NAME_KEY[game]) }) : t('join.title')}</h1>
      <p>{t('join.point')}</p>
      <Scanner onCode={(c) => go(c)} />
      <p style={{ textAlign: 'center' }}>{t('join.orType')}</p>
      <label style={{ position: 'relative', display: 'block' }}>
        <span className="sr-only" style={{ position: 'absolute', left: -9999 }}>{t('join.codeLabel')}</span>
        <div style={{ display: 'flex', gap: 8 }} aria-hidden="true">
          {chars.map((ch, i) => <div key={i} className="card" style={{ flex: 1, height: 56, display: 'grid', placeItems: 'center', font: '700 24px var(--font-display, Space Grotesk), sans-serif', padding: 0 }}>{ch}</div>)}
        </div>
        <input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} aria-label={t('join.codeLabel')} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={CODE_LENGTH}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, fontSize: 16 }} />
      </label>
      <PublicRooms onJoin={(c) => { if (name.trim()) go(c); else setCode(c); }} />
      <NameField value={name} onChange={setName} />
      <button className="btn orange spacer" disabled={!isCode(code)} onClick={() => go(code)}>{t('join.button')}</button>
      <BackLink fallback={joinBack(game, from)} className="link">{t('common.back')}</BackLink>
    </main>
  );
}

export function LobbyScreen({ lobby, me, reconnecting, problem, onReady, onStart, onWhotRules, onDraughtsMode, onDraughtsRules, onTicTacToeMode, onSetup, onLeave }: {
  lobby: PublicLobby; me: number; reconnecting: boolean; problem: string | null;
  onReady: (ready: boolean) => void; onStart: (o?: GameOptions, mode?: Mode) => void; onWhotRules?: (r: WhotRules) => void; onSetup?: (s: LobbySetup) => void; onDraughtsMode?: (m: DraughtsMode) => void; onTicTacToeMode?: (m: tictactoe.Mode) => void; onDraughtsRules?: (r: NonNullable<PublicLobby['draughtsRules']>) => void; onLeave: () => void;
}) {
  const t = useT();
  const mine = lobby.members.find((m) => m.id === me);
  const isHost = !!mine?.host;
  const [copied, setCopied] = useState(false);
  const [setup, setLocal] = useState<LobbySetup>(lobby.setup ?? DEFAULT_SETUP);
  const synced = JSON.stringify(lobby.setup);
  useEffect(() => { if (synced) setLocal(JSON.parse(synced) as LobbySetup); }, [synced]);
  const change = (patch: Partial<LobbySetup>) => { const next = { ...setup, ...patch }; setLocal(next); onSetup?.(next); };
  const { startCash: cash, jackpot, auctionOnDecline, buildEvenly, turnSeconds, mode: ludoMode } = setup;
  const game: GameKind = lobby.game ?? 'monopoly';
  const draughtsMode: DraughtsMode = lobby.draughts ?? 'classic';
  const draughtsRules = lobby.draughtsRules ?? { backward: false, majority: false };
  const gameName = t(GAME_NAME_KEY[game]);
  const link = typeof window === 'undefined' ? '' : joinLink(lobby.code, game);
  const waiting = lobby.members.find((m) => !m.ready);
  /** Whot! Knockout rounds or Finish order, with fewer players than they need (people left after the host chose). */
  const modeNeedsMore = lobby.game === 'whot' && !!lobby.whot?.mode && lobby.members.length < ELIMINATION_MIN_PLAYERS;
  const canStart = lobby.members.length >= 2 && !waiting && !modeNeedsMore;

  const share = async () => {
    try {
      const kind = usageGame(game);
      if (navigator.share) { await navigator.share({ title: gameName, text: t('lobby.shareText', { game: gameName, code: lobby.code }), url: link }); if (kind) track({ name: 'invite_share', game: kind, how: 'share' }); return; }
      await navigator.clipboard.writeText(link);
      if (kind) track({ name: 'invite_share', game: kind, how: 'copy' });
      setCopied(true); setTimeout(() => setCopied(false), 2000);
    } catch { /* share cancelled */ }
  };

  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <p>{lobby.game === 'ludo' ? t('ludo.title') : lobby.game === 'draughts' ? t('draughts.title') : lobby.game === 'whot' ? t('whot.title') : lobby.game === 'ayo' ? t('ayo.title') : lobby.game === 'snakes' ? t('snakes.title') : lobby.game === 'tictactoe' ? t('ttt.title') : 'Lagos Tycoon'}</p>
      <h1>{isHost ? t('lobby.host') : t('lobby.wait')}</h1>
      <p>{t('lobby.friends', { n: lobby.members.length, max: lobby.max })}</p>

      <div className="card" style={{ textAlign: 'center', padding: 22 }}>
        {link && <QR text={link} label={t('lobby.qrLabel', { code: lobby.code })} />}
        <div style={{ font: '700 34px var(--font-display, Space Grotesk), sans-serif', letterSpacing: 6, marginTop: 14 }} aria-label={t('lobby.codeLabel', { code: lobby.code.split('').join(' ') })}>{lobby.code}</div>
        <button className="link" onClick={share}>{copied ? t('lobby.copied') : t('lobby.share')}</button>
      </div>

      <div className="card">
        {lobby.members.map((m, seat) => (
          <div className="row" key={m.id}>
            <TokenBadge seat={seat} color={m.color} />
            <span style={{ flex: 1 }}>{m.name}{m.id === me ? ` ${t('lobby.you')}` : ''}{m.host ? ` ${t('lobby.hostTag')}` : ''}</span>
            <span className="tag" style={{ background: m.ready ? '#E3EBDD' : '#FFF3DC' }}>{m.ready ? t('lobby.ready') : t('lobby.notReady')}</span>
          </div>
        ))}
      </div>

      {lobby.game === 'draughts' && (
        <div className="card">
          <b style={{ fontSize: 13 }}>{t('draughts.mode')}</b>
          {isHost ? (
            <div className="btns" role="group" aria-label={t('draughts.mode')} style={{ marginTop: 8, flexWrap: 'wrap' }}>
              {(Object.keys(MODES) as DraughtsMode[]).map((m) => <button key={m} className="chip" aria-pressed={draughtsMode === m} onClick={() => onDraughtsMode?.(m)}>{t(`draughts.mode.${m}` as const)}</button>)}
            </div>
          ) : <p>{t(`draughts.mode.${draughtsMode}` as const)}</p>}
          {isHost && draughtsMode === 'classic' && (
            <>
              <b style={{ fontSize: 13, display: 'block', marginTop: 8 }}>{t('draughts.variants')}</b>
              <div className="btns" role="group" aria-label={t('draughts.variants')} style={{ marginTop: 8, flexWrap: 'wrap' }}>
                {(['backward', 'majority'] as const).map((k) => <button key={k} className="chip" aria-pressed={draughtsRules[k]} onClick={() => onDraughtsRules?.({ ...draughtsRules, [k]: !draughtsRules[k] })}>{t(`draughts.${k}` as const)}</button>)}
              </div>
            </>
          )}
          <ul className="lg-rules">{ruleLines(true, draughtsMode === 'classic' ? draughtsRules : MODES[draughtsMode]).map((k) => <li key={k}>{t(k)}</li>)}</ul>
        </div>
      )}

      {lobby.game === 'snakes' && (
        <div className="card"><ul className="lg-rules">{SNAKES_RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul></div>
      )}

      {lobby.game === 'ayo' && (
        <div className="card"><ul className="lg-rules">{RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul></div>
      )}

      {lobby.game === 'tictactoe' && (
        <div className="card">
          <b style={{ fontSize: 13 }}>{t('ttt.mode')}</b>
          {isHost ? (
            <div className="ttt-modes" role="group" aria-label={t('ttt.mode')} style={{ marginTop: 8 }}>
              {tictactoe.MODES.map((m) => <button key={m} className="chip" aria-pressed={(lobby.tictactoe ?? 'classic') === m} onClick={() => onTicTacToeMode?.(m)}>{t(`ttt.${m}` as const)}</button>)}
            </div>
          ) : <p>{t(`ttt.${lobby.tictactoe ?? 'classic'}` as const)}</p>}
          <p>{t(`ttt.r.${lobby.tictactoe ?? 'classic'}` as const)}</p>
        </div>
      )}

      {lobby.game === 'whot' && (
        <div className="card">
          {isHost
            ? <RuleSwitches rules={lobby.whot ?? CLASSIC} players={lobby.members.length} onChange={(r) => onWhotRules?.(r)} t={t} />
            : <>
                <b style={{ fontSize: 13 }}>{t('whot.houseRules')}</b>
                <ul className="lg-rules"><li>{t('whot.r.noSpecialOut')}</li>{houseRuleLines(lobby.whot).length === 0 ? <li>{t('whot.classic')}</li> : houseRuleLines(lobby.whot).map((k) => <li key={k}>{t(k)}</li>)}</ul>
              </>}
        </div>
      )}

      {isHost && lobby.game === 'ludo' && (
        <div className="card">
          <b style={{ fontSize: 13 }}>{t('ludo.mode')}</b>
          <div className="btns" style={{ marginTop: 8 }}>
            {LUDO_MODES.map((m) => <button key={m} className="chip" aria-pressed={ludoMode === m} onClick={() => change({ mode: m })}>{t(`ludo.mode.${m}` as const)}</button>)}
          </div>
        </div>
      )}

      {isHost && (lobby.game ?? 'monopoly') === 'monopoly' && (
        <div className="card">
          <b style={{ fontSize: 13 }}>{t('opt.startCash')}</b>
          <div className="btns" style={{ marginTop: 8 }}>
            {CASH.map((c) => <button key={c} className="chip" aria-pressed={cash === c} onClick={() => change({ startCash: c })}>{naira(c)}</button>)}
          </div>
          <div className="row" style={{ marginTop: 8, borderBottom: 0, paddingBottom: 0 }}>
            <span style={{ flex: 1, fontSize: 15 }}>{t('opt.jackpot')}</span>
            <button className="toggle" role="switch" aria-checked={jackpot} aria-label={t('opt.jackpot')} onClick={() => change({ jackpot: !jackpot })} />
          </div>
          <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span style={{ flex: 1, fontSize: 15 }}>{t('opt.auction')}</span>
            <button className="toggle" role="switch" aria-checked={auctionOnDecline} aria-label={t('opt.auction')} onClick={() => change({ auctionOnDecline: !auctionOnDecline })} />
          </div>
          <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
            <span style={{ flex: 1, fontSize: 15 }}>{t('opt.evenly')}</span>
            <button className="toggle" role="switch" aria-checked={buildEvenly} aria-label={t('opt.evenly')} onClick={() => change({ buildEvenly: !buildEvenly })} />
          </div>
          <b style={{ fontSize: 13, display: 'block', marginTop: 12 }}>{t('opt.turnTime')}</b>
          <div className="btns" style={{ marginTop: 8 }}>
            {TURN_CHOICES.map((c) => <button key={c} className="chip" aria-pressed={turnSeconds === c} onClick={() => change({ turnSeconds: c })}>{turnLabel(c, t('opt.off'))}</button>)}
          </div>
        </div>
      )}

      {!isHost && lobby.setup && (
        <section className="card" aria-label={t('lobby.settings')}>
          <b style={{ fontSize: 13 }}>{t('lobby.settings')}</b>
          {(lobby.game === 'ludo'
            ? [[t('ludo.mode'), t(`ludo.mode.${ludoMode}` as const)]]
            : [
                [t('opt.startCash'), naira(cash)],
                [t('opt.jackpot'), t(jackpot ? 'opt.on' : 'opt.off')],
                [t('opt.auction'), t(auctionOnDecline ? 'opt.on' : 'opt.off')],
                [t('opt.evenly'), t(buildEvenly ? 'opt.on' : 'opt.off')],
                [t('opt.turnTime'), turnLabel(turnSeconds, t('opt.off'))],
              ]
          ).map(([label, value]) => (
            <div className="row" key={label}>
              <span style={{ flex: 1, fontSize: 15 }}>{label}</span>
              <b style={{ fontSize: 15 }}>{value}</b>
            </div>
          ))}
        </section>
      )}

      <Alert text={reconnecting ? t('lobby.reconnecting') : problem} />
      {isHost
        ? <>
            <p style={{ textAlign: 'center' }}>{lobby.members.length < 2 ? t('lobby.needOne') : modeNeedsMore ? t('whot.mode.needs3') : waiting ? t('lobby.waitingFor', { name: waiting.name }) : t('lobby.everyone')}</p>
            <button className="btn orange spacer" disabled={!canStart || reconnecting} onClick={() => (lobby.game === 'draughts' ? onStart() : lobby.game === 'whot' || lobby.game === 'ayo' || lobby.game === 'snakes' || lobby.game === 'tictactoe' ? onStart() : lobby.game === 'ludo' ? onStart({ startCash: cash, jackpot, auctionOnDecline, buildEvenly, turnSeconds }, ludoMode) : onStart({ startCash: cash, jackpot, auctionOnDecline, buildEvenly, turnSeconds }))}>{t('setup.start')}</button>
          </>
        : <button className="btn orange spacer" aria-pressed={!!mine?.ready} disabled={reconnecting} onClick={() => onReady(!mine?.ready)}>{mine?.ready ? t('lobby.notReady') : t('lobby.imReady')}</button>}
      <button className="link" onClick={onLeave}>{t('lobby.leave')}</button>
    </main>
  );
}

/** Why a room would not let someone in. Mirrors the Room full / Room not found designs. */
/** Where "Play offline" leads: that game's own start screen. Lagos Tycoon goes straight to its setup. */
const offlineHome = (game: GameKind): string => (game === 'monopoly' ? '/setup' : gameHome(game));

/** The day's free online games are used up. Offline play is always open. */
/** `game`: the game being joined, so Back goes to its online page (where rooms are made and joined). */
export function LimitScreen({ limit, game = 'monopoly' }: { limit?: LimitInfo; game?: GameKind }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  // Website ads: undefined while they are off, or until Google has answered; null when it has no ad.
  const [webAd, setWebAd] = useState<ShowAd | null | undefined>(undefined);
  const [web, setWeb] = useState(false);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!webRewardOn()) return;
    setWeb(true); setWebAd(undefined);
    return prepareWebReward((show) => setWebAd(() => show));
  }, [round]);
  const waiting = web && webAd === undefined;
  const watch = async () => {
    setBusy(true); setNote(null);
    const r = await watchForBonus(limit?.allowed, undefined, undefined, web ? webAd : undefined);
    // An ad can be shown once, so ask for the next one.
    if (web && r !== 'ok') setRound((n) => n + 1);
    setBusy(false);
    if (r === 'ok') window.location.reload(); // join again, now with one more game allowed
    else setNote(t(r === 'unavailable' ? 'limit.adNone' : r === 'closed' ? 'limit.adClosed' : r === 'cap' ? 'limit.adCap' : 'limit.adFail'));
  };
  return (
    <main className="screen light" style={{ paddingTop: 44, justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ font: '700 54px var(--font-display, Space Grotesk), sans-serif' }} aria-hidden="true">{limit ? `${limit.used}/${limit.allowed}` : '!'}</div>
      <h1>{t('limit.title', { n: limit?.used ?? 0 })}</h1>
      <p>{t('limit.text', { wait: limit ? waitText(limit.resetAt, Date.now(), t) : '' })}</p>
      {note && <div className="toast" role="alert">{note}</div>}
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <button className="btn orange" disabled={busy || waiting} onClick={() => void watch()}>{busy || waiting ? t('limit.adBusy') : t('limit.ad')}</button>
        <Link href={offlineHome(game)} className="btn ghost" style={{ minHeight: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('limit.offline')}</Link>
        <BackLink fallback={onlineHome(game)} className="link">{t('common.back')}</BackLink>
      </div>
    </main>
  );
}

/**
 * The game that just finished was the player's last free online game today. A small notice over whatever screen is open:
 * the finished game stays visible behind it, and starting another online game shows the full options (an ad, or waiting).
 */
export function LimitNotice({ limit, onDismiss }: { limit: LimitInfo; onDismiss: () => void }) {
  const t = useT();
  return (
    <div className="toast" role="status" style={{ position: 'fixed', left: 12, right: 12, bottom: 'calc(12px + env(safe-area-inset-bottom, 0px))', zIndex: 50, display: 'flex', gap: 12, alignItems: 'center', boxShadow: '0 4px 18px rgba(0,0,0,.35)' }}>
      <span style={{ flex: 1 }}>
        <b style={{ display: 'block' }}>{t('limit.noticeTitle')}</b>
        {t('limit.noticeText', { n: limit.allowed, wait: waitText(limit.resetAt, Date.now(), t) })}
      </span>
      <button className="btn ghost small" onClick={onDismiss}>{t('host.ok')}</button>
    </div>
  );
}

/** A guest has used their online games for the day: signing in is how to get more. */
export function GuestLimitScreen({ game = 'monopoly' }: { game?: GameKind }) {
  const t = useT();
  return (
    <main className="screen light" style={{ paddingTop: 44, justifyContent: 'center', textAlign: 'center' }}>
      <h1>{t('limit.guestTitle')}</h1>
      <p>{t('limit.guestText')}</p>
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <Link href="/signin" className="btn orange" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('signin.signIn')}</Link>
        <Link href={offlineHome(game)} className="btn ghost" style={{ minHeight: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('limit.offline')}</Link>
        <BackLink fallback={onlineHome(game)} className="link">{t('common.back')}</BackLink>
      </div>
    </main>
  );
}

export function RoomProblem({ error, code, game = 'monopoly' }: { error: RoomError; code: string; game?: GameKind }) {
  const t = useT();
  if (error.code === 'limit') return <LimitScreen limit={error.limit} game={error.game ?? game} />;
  if (error.code === 'sign_in') return (
    <main className="screen light" style={{ paddingTop: 44, justifyContent: 'center', textAlign: 'center' }}>
      <h1>{t('room.signInTitle')}</h1>
      <p>{t('room.signInText')}</p>
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <Link href="/signin" className="btn orange" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('signin.signIn')}</Link>
        <BackLink fallback={onlineHome(game)} className="link">{t('common.back')}</BackLink>
      </div>
    </main>
  );
  const copy = {
    full: { big: '6/6', title: t('room.fullTitle'), text: t('room.fullText', { code }) },
    started: { big: '…', title: t('room.startedTitle'), text: t('room.startedText', { code }) },
    not_found: { big: '?', title: t('room.missingTitle'), text: t('room.missingText', { code }) },
  } as const;
  const c = copy[error.code as keyof typeof copy] ?? { big: '!', title: t('room.cantJoin'), text: roomErrorText(t, error.code) };
  return (
    <main className="screen light" style={{ paddingTop: 44, justifyContent: 'center', textAlign: 'center' }}>
      <div style={{ font: '700 54px var(--font-display, Space Grotesk), sans-serif' }} aria-hidden="true">{c.big}</div>
      <h1>{c.title}</h1>
      <p>{c.text}</p>
      <div className="btns spacer" style={{ flexDirection: 'column' }}>
        <Link href={onlineHome(game)} className="btn orange" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('online.create')}</Link>
        <Link href={joinPath(game)} className="btn ghost" style={{ minHeight: 46, display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('room.reenter')}</Link>
      </div>
    </main>
  );
}

const clock = (ms: number): string => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** Shown in place of the turn controls while the player whose turn it is has dropped (the Reconnect design). */
export function OfflineNotice({ name, until, isHost, onBot }: { name: string; until: number; isHost: boolean; onBot: () => void }) {
  const t = useT();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, until - now);
  return (
    <div className="card" role="status" style={{ color: 'var(--ink)' }}>
      <b>{t('offline.title', { name })}</b>
      <span className="sub" style={{ marginTop: 4 }}>{t('offline.held', { time: clock(left) })}</span>
      <p style={{ marginTop: 8 }}>{t('offline.waiting', { name })}</p>
      {isHost && <button className="btn orange small" style={{ marginTop: 10 }} onClick={onBot}>{t('offline.bot')}</button>}
    </div>
  );
}

/** Shown to the player hosting moves to (the New host design). */
export function NewHostScreen({ previous, onClose }: { previous?: string; onClose: () => void }) {
  const t = useT();
  return (
    <main className="screen dark" style={{ justifyContent: 'center', textAlign: 'center' }}>
      <h1>{t('host.title')}</h1>
      <p>{previous ? t('host.left', { name: previous }) : t('host.moved')} {t('host.continues')}</p>
      <button className="btn orange spacer" autoFocus onClick={onClose}>{t('host.ok')}</button>
    </main>
  );
}
