'use client';

import { TURN_CHOICES, turnLabel } from '@/lib/countdown';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { createGame } from '@lagos/engine';
import type { BotLevel } from '@lagos/engine';
import { TOKEN_COLORS, naira } from '@/lib/geo';
import { loadName, loadProfile } from '@/lib/profile';
import { saveSession } from '@/lib/session';
import { trackStart } from '@/lib/analytics';
import type { SeatConfig } from '@/lib/session';
import { useT } from '@/lib/use-t';
import type { Key, T } from '@/lib/i18n';
import { TokenBadge } from '@/components/TokenIcon';
import { BackLink } from '@/components/BackLink';

const CASH = [1000, 1500, 2500];
const label = (t: T, b: BotLevel | null): string => (b ? t('setup.botLabel', { level: t(`setup.${b}` as Key) }) : t('setup.human'));
const LEVELS: BotLevel[] = ['cautious', 'balanced', 'aggressive'];

const DEFAULTS: SeatConfig[] = [
  { name: 'Tunde', color: TOKEN_COLORS[0]!, bot: null },
  { name: 'Amaka', color: TOKEN_COLORS[1]!, bot: null },
  { name: 'Chidi', color: TOKEN_COLORS[2]!, bot: 'cautious' },
  { name: 'Bisi', color: TOKEN_COLORS[3]!, bot: 'balanced' },
];

export default function Setup() {
  const router = useRouter();
  const t = useT();
  const [seats, setSeats] = useState<SeatConfig[]>(DEFAULTS);
  const [cash, setCash] = useState(1500);
  const [jackpot, setJackpot] = useState(false);
  const [auctionOnDecline, setAuction] = useState(true);
  const [buildEvenly, setEvenly] = useState(true);
  const [turnSeconds, setTurnSeconds] = useState(0);
  const [picking, setPicking] = useState<number | null>(null); // seat whose bot level is being chosen
  const [level, setLevel] = useState<BotLevel>('balanced');

  // Seat 1 is the profile owner: their name and token colour, when they have set them.
  useEffect(() => {
    const name = loadName().trim(); const color = loadProfile().color;
    setSeats((all) => all.map((x, n) => {
      if (n === 0) return { ...x, ...(name ? { name } : {}), color };
      return x.color === color ? { ...x, color: all[0]!.color } : x; // hand the old colour on so nobody shares one
    }));
  }, []);

  const patch = (i: number, p: Partial<SeatConfig>) => setSeats((s) => s.map((x, n) => (n === i ? { ...x, ...p } : x)));

  const nextColor = (i: number) => {
    const used = new Set(seats.map((s) => s.color));
    const start = TOKEN_COLORS.indexOf(seats[i]!.color);
    for (let k = 1; k <= TOKEN_COLORS.length; k++) {
      const c = TOKEN_COLORS[(start + k) % TOKEN_COLORS.length]!;
      if (!used.has(c)) return c;
    }
    return seats[i]!.color;
  };

  const add = () => {
    if (seats.length >= 6) return;
    const color = TOKEN_COLORS.find((c) => !seats.some((s) => s.color === c)) ?? TOKEN_COLORS[0]!;
    setSeats([...seats, { name: t('setup.playerN', { n: seats.length + 1 }), color, bot: null }]);
  };

  const start = () => {
    const seen = new Map<string, number>();
    const cleaned = seats.map((s, n) => {
      const base = s.name.trim() || t('setup.playerN', { n: n + 1 });
      const k = (seen.get(base.toLowerCase()) ?? 0) + 1;
      seen.set(base.toLowerCase(), k);
      return { ...s, name: k > 1 ? `${base} ${k}` : base };
    });
    const seed = Math.floor(Math.random() * 2 ** 31);
    const state = createGame(cleaned.map((s) => s.name), seed, { startCash: cash, jackpot, auctionOnDecline, buildEvenly, turnSeconds });
    trackStart('tycoon', { vs: cleaned.some((s) => s.bot) ? 'bot' : 'local', players: cleaned.length });
    saveSession({ seats: cleaned, state, id: `local:${Date.now().toString(36)}${seed.toString(36)}` });
    router.push('/play');
  };

  const humans = seats.filter((s) => !s.bot).length;

  const pick = (i: number) => { setLevel(seats[i]!.bot ?? 'balanced'); setPicking(i); };

  if (picking !== null && seats[picking]) {
    const who = seats[picking]!.name.trim() || t('setup.playerN', { n: picking + 1 });
    return (
      <main className="screen light" style={{ paddingTop: 44 }}>
        <h1>{t('setup.botTitle')}</h1>
        <p>{t('setup.pickHow', { who })}</p>
        <div className="card" role="radiogroup" aria-label={t('setup.diffFor', { who })}>
          {LEVELS.map((l) => (
            <button key={l} role="radio" aria-checked={level === l} className="row lang" onClick={() => setLevel(l)}>
              <span style={{ flex: 1, textAlign: 'left', fontSize: 15 }}><b>{t(`setup.${l}` as Key)}</b><span className="sub">{t(`setup.${l}Note` as Key)}</span></span>
              <span className="radio" aria-hidden="true" />
            </button>
          ))}
        </div>
        {seats[picking]!.bot && <button className="link" onClick={() => { patch(picking, { bot: null }); setPicking(null); }}>{t('setup.makeHuman', { who })}</button>}
        <div className="btns spacer">
          <button className="btn ghost" onClick={() => setPicking(null)}>{t('common.cancel')}</button>
          <button className="btn orange" onClick={() => { patch(picking, { bot: level }); setPicking(null); }}>{t('common.save')}</button>
        </div>
      </main>
    );
  }

  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{t('setup.title')}</h1>
      <p>{t('setup.intro')}</p>

      <div className="card">
        {seats.map((s, i) => (
          <div className="row" key={i}>
            <button className="token-pick" aria-label={t('setup.changeColor', { who: s.name || t('setup.playerNLower', { n: i + 1 }) })} onClick={() => patch(i, { color: nextColor(i) })}><TokenBadge seat={i} color={s.color} size={34} /></button>
            <input className="name-input" value={s.name} maxLength={14} aria-label={t('setup.nameFor', { n: i + 1 })} onChange={(e) => patch(i, { name: e.target.value })} />
            <button className="tag" aria-label={t('setup.isTap', { who: s.name || t('setup.playerN', { n: i + 1 }), kind: label(t, s.bot) })} onClick={() => pick(i)}>
              {label(t, s.bot)}
            </button>
            <button className="x" aria-label={t('setup.remove', { who: s.name || t('setup.playerNLower', { n: i + 1 }) })} disabled={seats.length <= 2} onClick={() => setSeats(seats.filter((_, n) => n !== i))}>×</button>
          </div>
        ))}
      </div>

      <button className="btn ghost" style={{ color: 'var(--ink)', minHeight: 46 }} disabled={seats.length >= 6} onClick={add}>{t('setup.add')}</button>

      <div className="card">
        <b style={{ fontSize: 13 }}>{t('opt.startCash')}</b>
        <div className="btns" style={{ marginTop: 8 }}>
          {CASH.map((c) => <button key={c} className="chip" aria-pressed={cash === c} onClick={() => setCash(c)}>{naira(c)}</button>)}
        </div>
        <div className="row" style={{ marginTop: 8, borderBottom: 0, paddingBottom: 0 }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('opt.jackpot')}</span>
          <button className="toggle" role="switch" aria-checked={jackpot} aria-label={t('opt.jackpot')} onClick={() => setJackpot(!jackpot)} />
        </div>
        <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('opt.auction')}</span>
          <button className="toggle" role="switch" aria-checked={auctionOnDecline} aria-label={t('opt.auction')} onClick={() => setAuction(!auctionOnDecline)} />
        </div>
        <div className="row" style={{ borderBottom: 0, paddingBottom: 0 }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('opt.evenly')}</span>
          <button className="toggle" role="switch" aria-checked={buildEvenly} aria-label={t('opt.evenly')} onClick={() => setEvenly(!buildEvenly)} />
        </div>
        <b style={{ fontSize: 13, display: 'block', marginTop: 12 }}>{t('opt.turnTime')}</b>
        <div className="btns" style={{ marginTop: 8 }}>
          {TURN_CHOICES.map((c) => <button key={c} className="chip" aria-pressed={turnSeconds === c} onClick={() => setTurnSeconds(c)}>{turnLabel(c, t('opt.off'))}</button>)}
        </div>
      </div>

      {humans === 0 && <p>{t('setup.allBots')}</p>}
      <button className="btn orange spacer" onClick={start}>{t('setup.start')}</button>
      <BackLink fallback="/tycoon" className="link">{t('common.back')}</BackLink>
    </main>
  );
}
