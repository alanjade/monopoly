'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { snakes } from '@lagos/engine';
import { pushSoon } from '@/lib/cloud';
import { NAME_MAX, loadName, recordGame } from '@/lib/profile';
import { trackStart } from '@/lib/analytics';
import { defaultSeats, loadSnakes, saveSnakes } from '@/lib/snakes-session';
import type { SnakesSeat, SnakesSession } from '@/lib/snakes-session';
import { playCue } from '@/lib/sound';
import { useT } from '@/lib/use-t';
import { PauseMenu } from './PauseMenu';
import { RollDie } from './RollDie';
import { SEAT_COLORS, SnakesBoard } from './SnakesBoard';
import { BackLink } from '@/components/BackLink';

const BOT_MS = 900;
export const RULES = ['snakes.r.move', 'snakes.r.jump', 'snakes.r.six', 'snakes.r.win'] as const;

export default function SnakesGame() {
  const t = useT();
  const [saved, setSaved] = useState<SnakesSession | null>(null);
  const [count, setCount] = useState(2);
  const [seats, setSeats] = useState<SnakesSeat[]>(defaultSeats);
  const [game, setGame] = useState<{ id: number; g: snakes.Snakes } | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    setSaved(loadSnakes());
    const mine = loadName().trim();
    if (mine) setSeats((s) => s.map((x, i) => (i === 0 ? { ...x, name: mine } : x)));
  }, []);

  const g = game?.g;
  const botTurn = !!g && g.winner === null && seats[g.turn]!.bot;

  const step = () => setGame((cur) => (cur && cur.g.winner === null ? { ...cur, g: snakes.roll(cur.g) } : cur));

  useEffect(() => {
    if (!botTurn || menu) return;
    const timer = setTimeout(step, BOT_MS);
    return () => clearTimeout(timer);
  }, [botTurn, g, menu]);

  useEffect(() => {
    if (!game) return;
    saveSnakes({ ...game, seats });
    if (game.g.last) playCue(game.g.winner !== null ? 'win' : 'hop');
    // The record is for the player in seat one, when that is a person.
    if (game.g.winner !== null && !seats[0]!.bot && recordGame(`snakes:${game.id}`, game.g.winner === 0, 'snakes')) pushSoon();
  }, [game, seats]);

  const rules = <ul className="lg-rules">{RULES.map((k) => <li key={k}>{t(k)}</li>)}</ul>;
  const name = (i: number) => seats[i]!.name.trim() || defaultSeats()[i]!.name;
  const start = () => {
    if (!seats[0]!.bot) trackStart('snakes', { vs: seats.slice(0, count).some((s) => s.bot) ? 'bot' : 'local', players: count });
    setGame({ id: Date.now(), g: snakes.newGame(count, Math.floor(Math.random() * 2 ** 31)) });
  };

  if (!game || !g) {
    return (
      <main className="screen light" style={{ paddingTop: 28 }} aria-label={t('snakes.title')}>
        <h1>{t('snakes.title')}</h1>
        <div className="card">{rules}</div>
        <div className="btns" role="group" aria-label={t('ludo.playersN', { n: count })}>
          {[2, 3, 4].map((n) => <button key={n} className="chip" aria-pressed={count === n} onClick={() => setCount(n)}>{t('ludo.playersN', { n })}</button>)}
        </div>
        <div className="card">
          {seats.slice(0, count).map((s, i) => (
            <div className="row" key={i}>
              <input className="name-input" value={s.name} maxLength={NAME_MAX} aria-label={t('ludo.nameOf', { n: i + 1 })}
                onChange={(e) => setSeats(seats.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <button className="chip" aria-pressed={s.bot} aria-label={`${t('snakes.bot')} ${i + 1}`}
                onClick={() => setSeats(seats.map((x, j) => (j === i ? { ...x, bot: !x.bot } : x)))}>{t('snakes.bot')}</button>
            </div>
          ))}
        </div>
        <div className="btns spacer" style={{ flexDirection: 'column' }}>
          {saved && <button className="btn orange" onClick={() => { setSeats(saved.seats); setCount(saved.g.pos.length); setGame({ id: saved.id, g: saved.g }); }}>{t('ludo.continue')}</button>}
          <button className={saved ? 'btn ghost' : 'btn orange'} onClick={start}>{t('ludo.start')}</button>
          <Link href="/online#snakes" className="btn ghost" style={{ minHeight: 46 }}>{t('ludo.online')}</Link>
          <Link href="/host?game=snakes" className="btn ghost" style={{ minHeight: 46 }}>{t('home.wifi')}</Link>
          <Link href="/" className="btn ghost">{t('common.back')}</Link>
        </div>
      </main>
    );
  }

  const last = g.last;
  const status = g.winner !== null ? t('whot.won', { name: name(g.winner) }) : t('snakes.turn', { name: name(g.turn) });

  return (
    <main className="screen light snakes-screen" aria-label={t('snakes.title')}>
      <header className="lg-top">
        <BackLink fallback="/" className="btn ghost small">{t('common.back')}</BackLink>
        <h1>{t('snakes.title')}</h1>
        <button className="btn ghost small" onClick={() => setMenu(true)}>{t('pause.button')}</button>
      </header>
      {menu && <PauseMenu onResume={() => setMenu(false)} onNew={() => { setMenu(false); setSaved(g.winner === null ? { ...game, seats } : null); setGame(null); }} newLabel={t('ludo.new')} />}
      <ul className="btns sn-score" style={{ listStyle: 'none', padding: 0, flexWrap: 'wrap' }}>
        {g.pos.map((p, i) => <li key={i} style={{ fontWeight: g.turn === i ? 700 : 400 }}><span aria-hidden="true" style={{ color: SEAT_COLORS[i] }}>● </span>{name(i)}: {p}</li>)}
      </ul>
      <SnakesBoard pos={g.pos} label={g.pos.map((p, i) => `${name(i)}: ${p}`).join(', ')} />
      <RollDie value={last?.die ?? 0} rollKey={g.seed} label={last ? t('snakes.dieAria', { n: last.die }) : t('snakes.roll')} />
      <p className="lg-status" role="status" aria-live="polite">
        {last && `${t(`snakes.ev.${last.kind}` as const, { name: name(last.seat), die: last.die, to: last.to })} `}{status}
      </p>
      {g.winner !== null
        ? <button className="btn orange" onClick={start}>{t('ludo.again')}</button>
        : <button className="btn orange" disabled={botTurn} onClick={step}>{t('snakes.roll')}</button>}
    </main>
  );
}
