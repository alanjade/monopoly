'use client';

import { useState } from 'react';
import { BOARD } from '@lagos/engine';
import type { Action, GameState } from '@lagos/engine';
import { Alert } from './screens/ui';
import { TRADE_SECONDS, validFor } from './screens/Decisions';
import { OfferBoard } from './OfferBoard';
import { ClockBar, OfferBalance, OfferSide, SetNotes } from './TradeParts';
import { TokenBadge } from './TokenIcon';
import { GROUP_COLOR, naira } from '@/lib/geo';
import type { Trade } from '@lagos/engine';
import { changed, diffSide, hasHouses, ownedBy, tradeMarks, tradePartners } from '@/lib/trade';
import { clockText, useCountdown } from '@/lib/countdown';
import { useIsTablet } from '@/lib/use-tablet';
import { useT } from '@/lib/use-t';

/** `counter`: `draft` is the offer being answered, written from this player's side (see `counterDraft`); sending it counters instead of proposing. */
interface Props { state: GameState; seat: number; colors: string[]; send: (a: Action) => void; onClose: () => void; draft?: Trade | null; toast?: string | null; counter?: boolean }

const QUICK_CASH = [50, 100, 200];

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
      <div className="quick">
        {QUICK_CASH.map((n) => (
          <button key={n} type="button" className="chip mini" disabled={cash + n > p.cash} aria-label={t('tb.addCash', { title, amount: naira(n) })} onClick={() => setCash(cash + n)}>+{n}</button>
        ))}
        {cash > 0 && <button type="button" className="chip mini" aria-label={t('tb.clearCash', { title })} onClick={() => setCash(0)}>{t('tb.clear')}</button>}
      </div>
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

export function TradeBuilder({ state, seat, colors, send, onClose, draft, toast = null, counter = false }: Props) {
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

  // In a counter-offer, what moved compared with the offer being answered (draft is that offer from this player's side).
  const base = counter ? draft ?? null : null;
  const moved = base ? { give: diffSide(base.give, give), get: diffSide(base.get, get) } : null;
  const unchanged = !!moved && !changed(moved.give) && !changed(moved.get);
  const pending = state.trade;
  const left = useCountdown(TRADE_SECONDS, pending ? `${pending.from}:${pending.to}:${state.log.length}` : 'none', counter && !!pending, () => { send({ type: 'CANCEL_TRADE' }); onClose(); });
  const submit = () => send(counter ? { type: 'COUNTER_TRADE', give, get } : { type: 'PROPOSE_TRADE', to, give, get });
  const clock = counter && pending ? (
    <div className="card note">
      {validFor(t('trade.valid', { time: '\u0000' }), clockText(left))}
      <ClockBar left={left} total={TRADE_SECONDS} />
    </div>
  ) : null;

  if (confirming) {
    return (
      <main className="screen light property" aria-label={t('tb.aria')}>
        <h1>{t(counter ? 'trade.counterQ' : 'trade.sendQ', { name })}</h1>
        {(giveSq.length > 0 || getSq.length > 0) && <OfferBoard state={state} colors={colors} marks={tradeMarks(giveSq, getSq)} legend={[{ mark: 'give', label: t('trade.give') }, { mark: 'get', label: t('trade.get') }]} />}
        <OfferSide title={t('trade.give')} tone="give" state={state} who={state.players[seat]!.name} side={give} change={moved?.give} />
        <div className="swap" aria-hidden="true">⇅</div>
        <OfferSide title={t('trade.get')} tone="get" state={state} who={name} side={get} change={moved?.get} />
        <SetNotes state={state} seat={to} give={get} get={give} name={name} />
        <OfferBalance state={state} give={give} get={get} />
        {clock}
        <Alert text={toast} />
        <div className="actionbar">
          <div className="btns">
            <button className="btn ghost" onClick={() => setConfirming(false)}>{t('common.back')}</button>
            <button className="btn orange" autoFocus onClick={submit}>{t(counter ? 'trade.yesCounter' : 'trade.yesSend')}</button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className={`screen ${tablet ? 'dark' : 'light'} wide`} aria-label={t('tb.aria')}>
      <h1>{counter ? t('trade.counterTo', { name }) : t('trade.with', { name })}</h1>
      {counter ? clock : (
        <div className="btns" role="group" aria-label={t('tb.partner')} style={{ flexWrap: 'wrap' }}>
          {partners.map((i) => (
            <button key={i} className="chip" style={{ minWidth: 84 }} aria-pressed={to === i} onClick={() => pickPartner(i)}>
              <TokenBadge seat={i} color={colors[i]!} size={20} />
              {state.players[i]!.name}
            </button>
          ))}
        </div>
      )}
      <div className="cols">
      <Picker title={t('trade.give')} state={state} who={seat} picked={giveSq} toggle={(sq) => setGiveSq(flip(giveSq, sq))} cash={giveCash} setCash={setGiveCash} jail={giveJail} setJail={setGiveJail} />
      <Picker title={t('trade.get')} state={state} who={to} picked={getSq} toggle={(sq) => setGetSq(flip(getSq, sq))} cash={getCash} setCash={setGetCash} jail={getJail} setJail={setGetJail} />
      </div>
      {!empty && (
        <div className="summary">
          <SetNotes state={state} seat={seat} give={give} get={get} />
          <SetNotes state={state} seat={to} give={get} get={give} name={name} />
          <OfferBalance state={state} give={give} get={get} />
        </div>
      )}
      {unchanged && <p className="hint">{t('tb.changeSomething')}</p>}
      <Alert text={toast} />
      <div className="btns spacer">
        <button className="btn ghost" onClick={onClose}>{counter ? t('tb.backToOffer') : t('common.cancel')}</button>
        <button className="btn orange" disabled={empty || unchanged} onClick={() => setConfirming(true)}>{counter ? t('tb.sendCounter') : t('tb.send')}</button>
      </div>
    </main>
  );
}
