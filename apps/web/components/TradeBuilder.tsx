'use client';

import { useState } from 'react';
import { BOARD } from '@lagos/engine';
import type { Action, GameState } from '@lagos/engine';
import { Alert } from './screens/ui';
import { Side } from './screens/Decisions';
import { OfferBoard } from './OfferBoard';
import { TokenBadge } from './TokenIcon';
import { GROUP_COLOR, naira } from '@/lib/geo';
import type { Trade } from '@lagos/engine';
import { hasHouses, ownedBy, tradeMarks, tradePartners } from '@/lib/trade';
import { useIsTablet } from '@/lib/use-tablet';
import { useT } from '@/lib/use-t';

interface Props { state: GameState; seat: number; colors: string[]; send: (a: Action) => void; onClose: () => void; draft?: Trade | null; toast?: string | null }

function Picker({ title, state, who, picked, toggle, cash, setCash, jail, setJail }: {
  title: string; state: GameState; who: number; picked: number[]; toggle: (sq: number) => void;
  cash: number; setCash: (n: number) => void; jail: number; setJail: (n: number) => void;
}) {
  const t = useT();
  const p = state.players[who]!; const owned = ownedBy(state, who); const name = p.name;
  return (
    <fieldset className="pick">
      <legend>{title}</legend>
      <label className="cashrow">{t('tb.cash')}
        <input type="number" inputMode="numeric" min={0} max={p.cash} step={10} value={cash || ''} placeholder="0"
          aria-label={t('tb.cashFrom', { title, name })} onChange={(e) => setCash(Math.max(0, Math.floor(Number(e.target.value) || 0)))} />
        <small>{t('tb.of', { amount: naira(p.cash) })}</small>
      </label>
      {owned.length === 0 && <p>{t('tb.owns', { name })}</p>}
      {owned.map((i) => {
        const sq = BOARD[i]!; const blocked = hasHouses(state, i);
        return (
          <label key={i} className="own">
            <input type="checkbox" checked={picked.includes(i)} disabled={blocked} onChange={() => toggle(i)} aria-label={`${title}: ${sq.name}`} />
            <span className="swatch" style={{ background: sq.group ? GROUP_COLOR[sq.group] : '#14201A' }} aria-hidden="true" />
            <span className="nm">{sq.name}<small>{blocked ? t('tb.sellFirst') : state.holdings[i]!.mortgaged ? t('raise.mortgaged') : naira(sq.price ?? 0)}</small></span>
          </label>
        );
      })}
      {p.jailCards.length > 0 && (
        <label className="own">
          <input type="checkbox" checked={jail > 0} onChange={(e) => setJail(e.target.checked ? 1 : 0)} aria-label={`${title}: ${t('tb.jailCard')}`} />
          <span className="nm">{t('tb.jailCard')}</span>
        </label>
      )}
    </fieldset>
  );
}

export function TradeBuilder({ state, seat, colors, send, onClose, draft, toast = null }: Props) {
  const t = useT();
  const tablet = useIsTablet();
  const partners = tradePartners(state, seat);
  const [to, setTo] = useState(draft?.to ?? partners[0]!);
  const [giveCash, setGiveCash] = useState(draft?.give.cash ?? 0); const [getCash, setGetCash] = useState(draft?.get.cash ?? 0);
  const [giveSq, setGiveSq] = useState<number[]>(draft?.give.squares ?? []); const [getSq, setGetSq] = useState<number[]>(draft?.get.squares ?? []);
  const [giveJail, setGiveJail] = useState(draft?.give.jailCards ?? 0); const [getJail, setGetJail] = useState(draft?.get.jailCards ?? 0);
  const [confirming, setConfirming] = useState(false);
  const flip = (list: number[], sq: number) => (list.includes(sq) ? list.filter((x) => x !== sq) : [...list, sq]);

  const pickPartner = (i: number) => { setTo(i); setGetSq([]); setGetCash(0); setGetJail(0); };
  const empty = !giveCash && !getCash && !giveSq.length && !getSq.length && !giveJail && !getJail;

  const give = { cash: giveCash, squares: giveSq, jailCards: giveJail };
  const get = { cash: getCash, squares: getSq, jailCards: getJail };
  const name = state.players[to]!.name;

  if (confirming) {
    return (
      <main className="screen light property" aria-label={t('tb.aria')}>
        <h1>{t('trade.sendQ', { name })}</h1>
        {(giveSq.length > 0 || getSq.length > 0) && <OfferBoard state={state} colors={colors} marks={tradeMarks(giveSq, getSq)} legend={[{ mark: 'give', label: t('trade.give') }, { mark: 'get', label: t('trade.get') }]} />}
        <Side title={t('trade.give')} tone="give" state={state} who={name} side={give} />
        <div className="swap" aria-hidden="true">⇅</div>
        <Side title={t('trade.get')} tone="get" state={state} who={name} side={get} />
        <Alert text={toast} />
        <div className="actionbar">
          <div className="btns">
            <button className="btn ghost" onClick={() => setConfirming(false)}>{t('common.back')}</button>
            <button className="btn orange" autoFocus onClick={() => send({ type: 'PROPOSE_TRADE', to, give, get })}>{t('trade.yesSend')}</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={`screen ${tablet ? 'dark' : 'light'} wide`} aria-label={t('tb.aria')}>
      <h1>{t('trade.with', { name: state.players[to]!.name })}</h1>
      <div className="btns" role="group" aria-label={t('tb.partner')} style={{ flexWrap: 'wrap' }}>
        {partners.map((i) => (
          <button key={i} className="chip" style={{ minWidth: 84 }} aria-pressed={to === i} onClick={() => pickPartner(i)}>
            <TokenBadge seat={i} color={colors[i]!} size={20} />
            {state.players[i]!.name}
          </button>
        ))}
      </div>
      <div className="cols">
      <Picker title={t('trade.give')} state={state} who={seat} picked={giveSq} toggle={(sq) => setGiveSq(flip(giveSq, sq))} cash={giveCash} setCash={setGiveCash} jail={giveJail} setJail={setGiveJail} />
      <Picker title={t('trade.get')} state={state} who={to} picked={getSq} toggle={(sq) => setGetSq(flip(getSq, sq))} cash={getCash} setCash={setGetCash} jail={getJail} setJail={setGetJail} />
      </div>
      <Alert text={toast} />
      <div className="btns spacer">
        <button className="btn ghost" onClick={onClose}>{t('common.cancel')}</button>
        <button className="btn orange" disabled={empty} onClick={() => setConfirming(true)}>{t('tb.send')}</button>
      </div>
    </main>
  );
}
