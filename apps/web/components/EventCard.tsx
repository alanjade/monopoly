'use client';

import Link from 'next/link';
import type { GameState } from '@lagos/engine';
import { CARD_BY_ID, JAIL_FEE } from '@lagos/engine';
import { Line } from './screens/ui';
import type { GameEvent } from '@/lib/events';
import { naira } from '@/lib/geo';
import { cardText, cardTitle } from '@/lib/card-i18n';
import { levelText } from '@/lib/property';
import { describeSide } from '@/lib/trade';
import { useT } from '@/lib/use-t';
import type { T } from '@/lib/i18n';

type Tone = 'light' | 'dark';
interface View { tone: Tone; eyebrow: string; title: string; button: string; body: React.ReactNode }

const figure = (text: string, color: string) => <div className="figure" style={{ color }}>{text}</div>;

function view(e: GameEvent, state: GameState, t: T): View {
  const name = state.players[e.seat]!.name;
  switch (e.kind) {
    case 'card': {
      const keep = e.title === 'Get out of jail free';
      const card = CARD_BY_ID[e.id];
      const title = card ? cardTitle(t, card) : e.title;
      const text = card ? cardText(t, card) : e.text;
      const owambe = e.deck === 'owambe';
      return {
        tone: 'dark', eyebrow: t('ev.cardEye', { deck: keep ? t('ev.keepCard') : owambe ? t('ev.owambe') : t('ev.goslow'), name }), title, button: keep ? t('ev.keepBtn') : t('ev.okay'),
        body: (
          <div className={`playing ${keep ? 'keep' : owambe ? 'owambe' : 'goslow'}`}>
            <div className="icon" aria-hidden="true">{keep ? '✓' : owambe ? '₦' : '🚦'}</div>
            <h2>{title}</h2>
            <p>{text}</p>
          </div>
        ),
      };
    }
    case 'trade': {
      const title = t(e.accepted ? 'trade.accepted' : 'trade.declined', { name: e.to });
      return {
        tone: 'light', eyebrow: t('trade.with', { name: e.to }), title, button: t('ev.okay'),
        body: (
          <>
            <div className="center">
              <div className={`verdict ${e.accepted ? 'yes' : 'no'}`} aria-hidden="true">{e.accepted ? '✓' : '✕'}</div>
              <h2>{title}</h2>
              {!e.accepted && <p>{t('trade.unchanged')}</p>}
            </div>
            {e.accepted && (
              <div className="card">
                <Line label={t('trade.give')}>{describeSide(e.give)}</Line>
                <Line label={t('trade.get')}>{describeSide(e.get)}</Line>
              </div>
            )}
          </>
        ),
      };
    }
    case 'rent':
      return {
        tone: 'light', eyebrow: t('ev.rentEye', { name, owner: e.owner }), title: t('ev.rentDue'), button: t('ev.payRent'),
        body: (
          <>
            <div className="card center" style={{ padding: 26 }}>
              <b>{e.square !== undefined && e.houses ? `${e.square} · ${levelText(e.houses, t).toLowerCase()}` : e.square ?? e.place}</b>
              {figure(`−${naira(e.amount)}`, '#D9342B')}
              <p>{t('ev.paidTo', { owner: e.owner })}</p>
            </div>
            <div className="card">
              <Line label={t('ev.yourCash')}>{naira(e.balance + e.amount)}</Line>
              <Line label={t('ev.afterRent')}>{naira(e.balance)}</Line>
            </div>
          </>
        ),
      };
    case 'tax':
      return {
        tone: 'light', eyebrow: t('buy.landed', { name }), title: e.name, button: t('ev.okay'),
        body: <div className="card center" style={{ padding: 30 }}><div className="hero" aria-hidden="true">🧾</div><h2>{e.name}</h2>{figure(`−${naira(e.amount)}`, '#D9342B')}<p>{t('ev.paidBank')}</p></div>,
      };
    case 'go':
      return {
        tone: 'dark', eyebrow: t('ev.round', { round: e.round }), title: t('ev.passedGo', { name }), button: t('ev.continue'),
        body: (
          <div className="center">
            <div className="figure" style={{ color: '#F2C230' }} aria-hidden="true">GO</div>
            <h2>{t('ev.passedGo', { name })}</h2>
            <p>{t('ev.salary')}</p>
            {figure(`+${naira(e.amount)}`, '#7BD89B')}
            <p>{t('ev.newBalance', { amount: naira(e.balance) })}</p>
          </div>
        ),
      };
    case 'jackpot':
      return {
        tone: 'dark', eyebrow: t('ev.freeParking'), title: t('ev.wins', { name }), button: t('ev.collect', { amount: naira(e.amount) }),
        body: (
          <div className="center">
            <div className="hero" aria-hidden="true">🅿️</div>
            {figure(naira(e.amount), '#F2C230')}
            <h2>{t('ev.wins', { name })}</h2>
            <p>{t('ev.potNote')}</p>
            <p style={{ marginTop: 12 }}>{t('ev.newBalance', { amount: naira(e.balance) })}</p>
          </div>
        ),
      };
    case 'park':
      return {
        tone: 'light', eyebrow: t('buy.landed', { name }), title: t('ev.freeParking'), button: t('controls.endTurn'),
        body: (
          <div className="card center" style={{ padding: 30 }}>
            <div className="park-badge" aria-hidden="true">P</div>
            <h2 style={{ marginTop: 14 }}>{t('ev.freeParking')}</h2>
            <p style={{ marginTop: 8, fontSize: 16 }}>
              {state.rules.jackpot ? t('ev.potEmpty') : t('ev.breather')}
            </p>
          </div>
        ),
      };
    case 'jail':
      return {
        tone: 'dark', eyebrow: t('ev.alausa'), title: t('ev.toJail', { name }), button: t('ev.okay'),
        body: <div className="center"><div className="hero" aria-hidden="true">🚔</div><h2>{t('ev.toJail', { name })}</h2><p>{t('ev.jailNote', { fee: naira(JAIL_FEE) })}</p></div>,
      };
    case 'bankrupt':
      return {
        tone: 'dark', eyebrow: name, title: t('ev.isBankrupt', { name }), button: t('ev.watch'),
        body: (
          <>
            <div className="center">
              {figure('₦0', '#D9342B')}
              <h2>{t('ev.isBankrupt', { name })}</h2>
              <p>{t('ev.couldnt', { owed: naira(e.owed), to: e.to ?? t('raise.bank') })}</p>
            </div>
            <div className="card">
              <Line label={e.to ? t('ev.propsTo', { to: e.to }) : t('ev.propsBank')}>{e.properties}</Line>
              {e.to && <Line label={t('ev.cashOver')}>{naira(e.cash)}</Line>}
              <Line label={t('ev.left')}>{e.left}</Line>
            </div>
          </>
        ),
      };
  }
}

/** A full screen for something that just happened to a human player. */
export function EventCard({ event, state, onClose }: { event: GameEvent; state: GameState; onClose: () => void }) {
  const t = useT();
  const v = view(event, state, t);
  return (
    <main className={`screen ${v.tone}`} role="dialog" aria-modal="true" aria-label={v.title}>
      <p className="center">{v.eyebrow}</p>
      <div className="event-body">{v.body}</div>
      <button className="btn orange" autoFocus onClick={onClose}>{v.button}</button>
      {event.kind === 'bankrupt' && <Link href="/tycoon" className="btn ghost">{t('pause.leave')}</Link>}
    </main>
  );
}
