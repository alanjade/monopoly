'use client';

import { useState } from 'react';
import { BOARD, CARD_BY_ID, HOUSE_COST, INCOME_TAX_INDEX, JAIL_FEE, MAX_COUNTERS, PLAYER_COLORS, incomeTaxShare, mortgageValue, rentTable, stuckFee } from '@lagos/engine';
import type { Action, GameState } from '@lagos/engine';
import { Die } from '../Dice';
import { OfferBoard } from '../OfferBoard';
import { ClockBar, NegotiationTrail, OfferBalance, OfferSide, SetNotes, changesSince } from '../TradeParts';
import { TokenBadge } from '../TokenIcon';
import { Dot, Line, Screen } from './ui';
import { clockText, useCountdown } from '@/lib/countdown';
import { naira } from '@/lib/geo';
import { bandInk, squareColor } from '@/lib/property';
import { givenBy, ownedBy, tradeMarks } from '@/lib/trade';
import { useT } from '@/lib/use-t';

export const AUCTION_SECONDS = 12;
export const TRADE_SECONDS = 60;

interface Props { state: GameState; seat: number; send: (a: Action) => void }

export function BuyScreen({ state, seat, send }: Props) {
  const t = useT();
  const me = state.players[seat]!;
  const sq = BOARD[me.pos]!; const price = sq.price!;
  const pass = state.rules.auctionOnDecline === false ? t('buy.skipShort') : t('buy.auction');
  const after = me.cash >= price ? t('buy.after', { amount: naira(me.cash - price) }) : t('buy.cant');
  const buttons = (buy: string, pass: string) => (
    <>
      <button className="btn orange spacer" disabled={me.cash < price} onClick={() => send({ type: 'BUY' })}>{buy}</button>
      <button className="btn ghost" onClick={() => send({ type: 'DECLINE' })}>{pass}</button>
    </>
  );

  if (sq.kind === 'prop') {
    const rents = rentTable(sq.i);
    return (
      <Screen tone="dark">
        <p>{t('buy.landed', { name: me.name })}</p>
        <div className="card deed">
          <div className="band" style={{ background: squareColor(sq), color: bandInk(sq) }}>{sq.name}</div>
          <div className="body">
            <Line label={t('buy.price')}>{naira(price)}</Line>
            <Line label={t('buy.rent')}>{naira(rents[0]!)}</Line>
            <Line label={t('buy.house1')}>{naira(rents[1]!)}</Line>
          </div>
        </div>
        <p className="center">{t('buy.cash', { cash: naira(me.cash), after })}</p>
        {buttons(t('buy.buyFor', { price: naira(price) }), state.rules.auctionOnDecline === false ? t('buy.skip') : t('buy.sendAuction'))}
      </Screen>
    );
  }

  const station = sq.kind === 'station';
  return (
    <Screen tone="dark">
      <h1>{sq.name}</h1>
      <p>{t('buy.priceLine', { kind: station ? t('buy.transport') : t('buy.utility'), price: naira(price) })}</p>
      <div className="hero" aria-hidden="true">{station ? '🚌' : sq.name === 'Water' ? '💧' : '💡'}</div>
      {station ? (
        <div className="card">
          {[25, 50, 100, 200].map((rent, n) => <Line key={rent} label={n === 0 ? t('buy.station1') : t('buy.stations', { n: n + 1 })}>{t('buy.rentLine', { amount: naira(rent) })}</Line>)}
        </div>
      ) : (
        <div className="card">{t('buy.utilityRent')}</div>
      )}
      <p className="center">{t('buy.cash', { cash: naira(me.cash), after })}</p>
      {buttons(t('buy.buy', { price: naira(price) }), pass)}
    </Screen>
  );
}

/** Each bidder's latest bid in the auction that is running, read from the log. */
function latestBids(state: GameState): Map<string, number> {
  const bids = new Map<string, number>();
  for (let n = state.log.length - 1; n >= 0 && !state.log[n]!.startsWith('Auction started'); n--) {
    const m = state.log[n]!.match(/^(.+) bids ₦(\d+)$/);
    if (m && !bids.has(m[1]!)) bids.set(m[1]!, Number(m[2]));
  }
  return bids;
}

export function AuctionScreen({ state, colors, bots, labels = bots, send }: { state: GameState; colors: string[]; bots: boolean[]; labels?: boolean[]; send: (a: Action) => void }) {
  const t = useT();
  const [step, setStep] = useState(10);
  const a = state.auction!; const sq = BOARD[a.square]!;
  const bidder = state.players[a.toAct]!;
  const mine = !bots[a.toAct];
  const amount = a.high + step;
  const bids = latestBids(state);
  const left = useCountdown(AUCTION_SECONDS, `${a.square}:${a.toAct}:${a.high}:${a.passed.length}`, mine, () => send({ type: 'PASS_BID' }));

  return (
    <Screen tone="dark" className="property">
      <p>{t('auction.title')}</p>
      <h1>{sq.name}</h1>
      {sq.price != null && <p className="center">{t('buy.price')} · {naira(sq.price)}</p>}
      <OfferBoard state={state} colors={colors} marks={{ [a.square]: 'focus' }} />
      <div className="card center" style={{ padding: 24 }}>
        <p>{a.highBidder === null ? t('auction.none') : t('auction.highest', { name: state.players[a.highBidder]!.name })}</p>
        <div className="figure">{naira(a.high)}</div>
        {mine && <span className="timer" role="timer">{t('auction.left', { time: clockText(left) })}</span>}
      </div>
      <p className="center">{mine ? t('auction.yourBid', { name: bidder.name, cash: naira(bidder.cash) }) : t('auction.bidding', { name: bidder.name })}</p>
      <div className="btns" role="group" aria-label={t('auction.raise')}>
        {[10, 20, 50].map((inc) => (
          <button key={inc} className="btn ghost choice" aria-pressed={step === inc} onClick={() => setStep(inc)}>+{naira(inc)}</button>
        ))}
      </div>
      <div className="card">
        {state.players.map((p, i) => p.bankrupt ? null : (
          <div className="row" key={p.id}>
            <TokenBadge seat={i} color={colors[i]!} />
            <span style={{ flex: 1 }}>{p.name}{labels[i] ? ` ${t('auction.bot')}` : ''}</span>
            {a.passed.includes(i) ? <span className="tag">{t('auction.passed')}</span> : <b>{bids.has(p.name) ? naira(bids.get(p.name)!) : '—'}</b>}
          </div>
        ))}
      </div>
      <div className="actionbar">
        <div className="btns">
          <button className="btn ghost" style={{ flex: '0 0 35%' }} disabled={!mine} onClick={() => send({ type: 'PASS_BID' })}>{t('auction.pass')}</button>
          <button className="btn orange" disabled={!mine || amount > bidder.cash} onClick={() => send({ type: 'BID', amount })}>{t('auction.bid', { amount: naira(amount) })}</button>
        </div>
      </div>
    </Screen>
  );
}

export function JailScreen({ state, seat, send, onManage }: Props & { onManage: () => void }) {
  const t = useT();
  const me = state.players[seat]!;
  return (
    <Screen tone="light">
      <h1>{t('jail.title')}</h1>
      <p>{t('jail.sub', { name: me.name, n: me.jailTurns + 1 })}</p>
      <div className="card center" style={{ padding: 24 }}>
        <div className="dice" style={{ justifyContent: 'center' }} aria-hidden="true"><Die n={state.dice[0]} /><Die n={state.dice[1]} /></div>
        <p style={{ marginTop: 14 }}>{t('jail.doubles')}</p>
      </div>
      <button className="btn spacer" disabled={me.cash < JAIL_FEE} onClick={() => send({ type: 'PAY_JAIL' })}>{t('jail.pay', { fee: naira(JAIL_FEE) })}</button>
      <button className="btn ghost" disabled={me.jailCards.length === 0} onClick={() => send({ type: 'USE_JAIL_CARD' })}>{t('jail.card')}</button>
      <button className="btn orange" onClick={() => send({ type: 'ROLL' })}>{t('jail.roll')}</button>
      {ownedBy(state, seat).length > 0 && <button className="link" onClick={onManage}>{t('controls.properties')}</button>}
    </Screen>
  );
}

export function TaxScreen({ state, seat, send }: Props) {
  const t = useT();
  const me = state.players[seat]!;
  const share = incomeTaxShare(me.cash); const flat = BOARD[INCOME_TAX_INDEX]!.amount!;
  const cheaper = share <= flat ? 'percent' : 'flat';
  const [choice, setChoice] = useState<'percent' | 'flat'>(cheaper);
  const amount = choice === 'percent' ? share : flat;
  return (
    <Screen tone="light">
      <p className="center">{t('buy.landed', { name: me.name })}</p>
      <div className="card center" style={{ padding: 30, margin: 'auto 0' }}>
        <div className="hero" aria-hidden="true">🧾</div>
        <h1 style={{ margin: '8px 0' }}>{t('tax.title')}</h1>
        <p>{t('tax.text', { flat: naira(flat) })}</p>
        <div className="btns" style={{ marginTop: 20 }} role="group" aria-label={t('tax.how')}>
          <button className="option" aria-pressed={choice === 'percent'} onClick={() => setChoice('percent')}>
            <b>{naira(share)}</b><small>{t('tax.percentOf', { cash: naira(me.cash) })}</small>
          </button>
          <button className="option" aria-pressed={choice === 'flat'} onClick={() => setChoice('flat')}>
            <b>{naira(flat)}</b><small>{t('tax.flat')}</small>
          </button>
        </div>
      </div>
      <button className="btn orange" onClick={() => send({ type: 'PAY_TAX', choice })}>{choice === cheaper ? t('tax.payCheaper', { amount: naira(amount) }) : t('tax.pay', { amount: naira(amount) })}</button>
    </Screen>
  );
}

export function GoSlowScreen({ state, seat, send }: Props) {
  const t = useT();
  const me = state.players[seat]!;
  const card = CARD_BY_ID[state.lastCard!]!; const fee = stuckFee(state);
  return (
    <Screen tone="dark">
      <h1>{card.title}</h1>
      <p>{t('slow.event', { name: me.name })}</p>
      <div className="hero" aria-hidden="true">🚗</div>
      <div className="card">{card.text}</div>
      <button className="btn orange spacer" disabled={me.cash < fee} onClick={() => send({ type: 'PAY_OKADA' })}>{t('slow.okada', { fee: naira(fee) })}</button>
      <button className="btn ghost" onClick={() => send({ type: 'WAIT_IT_OUT' })}>{t('slow.wait')}</button>
    </Screen>
  );
}

/** Shown while the player owes more than they hold, and when they pay once they have raised it. */
export function RaiseCashScreen({ state, seat, send }: Props) {
  const t = useT();
  const me = state.players[seat]!; const d = state.debt!;
  const to = d.to === null ? t('raise.bank') : state.players[d.to]!.name;
  const short = d.amount - me.cash;
  const mine = ownedBy(state, seat);
  return (
    <Screen tone="light">
      <h1>{t('raise.title')}</h1>
      <p>{t('raise.owe', { name: me.name, amount: naira(d.amount), to, cash: naira(me.cash) })}{short > 0 ? t('raise.short', { amount: naira(short) }) : ''}</p>
      <div className="card">
        {mine.length === 0 && <p>{t('raise.nothing')}</p>}
        {mine.map((i) => {
          const sq = BOARD[i]!; const h = state.holdings[i]!;
          const sale = h.houses > 0 ? Math.floor(HOUSE_COST[sq.group!]! / 2) : 0;
          return (
            <div className="row" key={i}>
              <Dot color={squareColor(sq)} />
              <span style={{ flex: 1 }}>
                <b>{sq.name}</b>
                <small className="sub">{h.mortgaged ? t('raise.mortgaged') : sale ? t('raise.sellHouse', { amount: naira(sale) }) : t('raise.mortValue', { amount: naira(mortgageValue(sq.price!)) })}</small>
              </span>
              {sale > 0
                ? <button className="btn small ghost" aria-label={t('raise.sellAria', { name: sq.name })} onClick={() => send({ type: 'SELL_HOUSE', square: i })}>{t('raise.sell')}</button>
                : !h.mortgaged && <button className="btn small ghost" aria-label={t('raise.mortAria', { name: sq.name })} onClick={() => send({ type: 'MORTGAGE', square: i })}>{t('raise.mortgage')}</button>}
            </div>
          );
        })}
      </div>
      <div className="card note">{t('raise.note')}</div>
      <button className="btn orange spacer" disabled={short > 0} onClick={() => send({ type: 'PAY_DEBT' })}>{t('raise.pay', { amount: naira(d.amount) })}</button>
      <button className="link" onClick={() => send({ type: 'DECLARE_BANKRUPT' })}>{t('raise.bankrupt')}</button>
    </Screen>
  );
}

/** The offer-valid sentence with the time in bold: `text` carries a NUL where the time goes (word order differs by language). */
export function validFor(text: string, time: string) {
  const [pre, post] = text.split('\u0000');
  return <>{pre}<b role="timer">{time}</b>{post}</>;
}

/** A pending offer: the invited player accepts, rejects or counters; the proposer watches a bot decide. */
export function TradeReviewScreen({ state, colors = PLAYER_COLORS, bots, send, onEdit, onCounter }: { state: GameState; colors?: string[]; bots: boolean[]; send: (a: Action) => void; onEdit: () => void; onCounter?: () => void }) {
  const tr = useT();
  const t = state.trade!;
  const invited = !bots[t.to]; // a human invitee answers on this screen; otherwise the proposer is looking
  const me = invited ? t.to : t.from; // whose side of the table this screen shows
  const from = state.players[t.from]!.name; const to = state.players[t.to]!.name;
  const mine = givenBy(t, me); const theirs = givenBy(t, me === t.from ? t.to : t.from);
  const other = state.players[me === t.from ? t.to : t.from]!.name;
  const since = changesSince(t, me);
  const canCounter = invited && !!onCounter && (t.counters ?? 0) < MAX_COUNTERS;
  const [answer, setAnswer] = useState<null | 'ACCEPT_TRADE' | 'REJECT_TRADE'>(null); // picked, not yet confirmed
  const left = useCountdown(TRADE_SECONDS, `${t.from}:${t.to}:${state.log.length}`, true, () => send({ type: 'CANCEL_TRADE' }));
  return (
    <Screen tone="light" className="property">
      <h1>{tr('trade.with', { name: invited ? from : to })}</h1>
      <NegotiationTrail state={state} trade={t} />
      {(t.give.squares.length > 0 || t.get.squares.length > 0) && <OfferBoard state={state} colors={colors} marks={tradeMarks(mine.squares, theirs.squares)} legend={[{ mark: 'give', label: tr('trade.give') }, { mark: 'get', label: tr('trade.get') }]} />}
      <OfferSide title={tr('trade.give')} tone="give" state={state} who={state.players[me]!.name} side={mine} change={since?.mine} />
      <div className="swap" aria-hidden="true">⇅</div>
      <OfferSide title={tr('trade.get')} tone="get" state={state} who={other} side={theirs} change={since?.theirs} />
      <SetNotes state={state} seat={me} give={mine} get={theirs} />
      <OfferBalance state={state} give={mine} get={theirs} />
      <div className={`card note${invited ? '' : ' thinking'}`}>
        {invited ? tr('trade.waiting', { to, from }) : tr('trade.reviewing', { to })} {validFor(tr('trade.valid', { time: '\u0000' }), clockText(left))}
        <ClockBar left={left} total={TRADE_SECONDS} />
      </div>
      <div className="actionbar">
      {invited && answer && <h2 className="center" role="status">{tr(answer === 'ACCEPT_TRADE' ? 'trade.acceptQ' : 'trade.rejectQ')}</h2>}
      <div className="btns">
        {invited && answer ? (
          <>
            <button className="btn ghost" onClick={() => setAnswer(null)}>{tr('common.back')}</button>
            <button className="btn orange" autoFocus onClick={() => send({ type: answer })}>{tr(answer === 'ACCEPT_TRADE' ? 'trade.yesAccept' : 'trade.yesReject')}</button>
          </>
        ) : invited ? (
          <>
            <button className="btn ghost" onClick={() => setAnswer('REJECT_TRADE')}>{tr('trade.reject')}</button>
            {canCounter && <button className="btn ghost counter" onClick={onCounter}>{tr('trade.counter')}</button>}
            <button className="btn orange" onClick={() => setAnswer('ACCEPT_TRADE')}>{tr('trade.accept')}</button>
          </>
        ) : (
          <>
            <button className="btn ghost" onClick={() => send({ type: 'CANCEL_TRADE' })}>{tr('trade.cancel')}</button>
            <button className="btn orange" onClick={onEdit}>{tr('trade.edit')}</button>
          </>
        )}
      </div>
      </div>
    </Screen>
  );
}

