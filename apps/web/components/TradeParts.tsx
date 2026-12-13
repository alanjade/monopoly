'use client';

import { BOARD, MAX_COUNTERS } from '@lagos/engine';
import type { GameState, Trade, TradeSide } from '@lagos/engine';
import { GROUP_COLOR, naira } from '@/lib/geo';
import { groupName } from '@/lib/property';
import { balanceFor, changed, describeSide, diffSide, setEffects, sideValue } from '@/lib/trade';
import type { SideChange } from '@/lib/trade';
import { useT } from '@/lib/use-t';

/** One side of an offer: what is changing hands, what it is worth on paper, and (in a counter) what moved since last time. */
export function OfferSide({ title, tone, state, who, side, change }: {
  title: string; tone: 'give' | 'get'; state: GameState; who: string; side: TradeSide; change?: SideChange | null;
}) {
  const t = useT();
  const empty = side.cash === 0 && side.squares.length === 0 && side.jailCards === 0;
  const chips: { key: string; up: boolean; text: string }[] = [];
  if (change) {
    if (change.cash) chips.push({ key: 'cash', up: change.cash > 0, text: t(change.cash > 0 ? 'trade.moreCash' : 'trade.lessCash', { amount: naira(Math.abs(change.cash)) }) });
    for (const i of change.added) chips.push({ key: `a${i}`, up: true, text: t('trade.added', { name: BOARD[i]!.name }) });
    for (const i of change.removed) chips.push({ key: `r${i}`, up: false, text: t('trade.removed', { name: BOARD[i]!.name }) });
    if (change.jailCards) chips.push({ key: 'jail', up: change.jailCards > 0, text: t(change.jailCards > 0 ? 'trade.jailMore' : 'trade.jailLess') });
  }
  return (
    <section className={`card offer ${tone}`} aria-label={title}>
      <div className="offer-head">
        <p className="eyebrow">{title}</p>
        <b className="worth" aria-label={t('trade.worth', { amount: naira(sideValue(state, side)) })}>{naira(sideValue(state, side))}</b>
      </div>
      {empty ? <p className="offer-empty">{t('trade.nothingFrom', { name: who })}</p> : (
        <ul className="offer-list">
          {side.cash > 0 && <li><span className="swatch cash" aria-hidden="true">₦</span><span className="nm">{t('tb.cash')}</span><b>{naira(side.cash)}</b></li>}
          {side.squares.map((i) => {
            const sq = BOARD[i]!; const mortgaged = !!state.holdings[i]?.mortgaged;
            return (
              <li key={i}>
                <span className="swatch" style={{ background: sq.group ? GROUP_COLOR[sq.group] : '#14201A' }} aria-hidden="true" />
                <span className="nm">{sq.name}{mortgaged && <small>{t('trade.mortgaged')}</small>}</span>
                <b>{naira(sq.price ?? 0)}</b>
              </li>
            );
          })}
          {side.jailCards > 0 && <li><span className="swatch cash" aria-hidden="true">★</span><span className="nm">{t('tb.jailCard')}{side.jailCards > 1 ? ` ×${side.jailCards}` : ''}</span><b>{naira(side.jailCards * 50)}</b></li>}
        </ul>
      )}
      {chips.length > 0 && (
        <p className="chips" aria-label={t('trade.changes')}>
          {chips.map((c) => <span key={c.key} className={`chg ${c.up ? 'up' : 'down'}`}>{c.text}</span>)}
        </p>
      )}
    </section>
  );
}

/** Both sides weighed at face value, as a bar and a sentence. The viewer is the one who gives `give` and gets `get`. */
export function OfferBalance({ state, give, get }: { state: GameState; give: TradeSide; get: TradeSide }) {
  const t = useT();
  const out = sideValue(state, give); const inn = sideValue(state, get);
  const net = balanceFor(state, give, get);
  const total = out + inn || 1;
  const text = net === 0 ? t('trade.balEven') : net > 0 ? t('trade.balUp', { amount: naira(net) }) : t('trade.balDown', { amount: naira(-net) });
  return (
    <div className={`balance ${net > 0 ? 'up' : net < 0 ? 'down' : 'even'}`}>
      <div className="bar" aria-hidden="true">
        <span className="out" style={{ width: `${Math.round((out / total) * 100)}%` }} />
        <span className="in" style={{ width: `${Math.round((inn / total) * 100)}%` }} />
      </div>
      <p><b>{text}</b> <small>{t('trade.balNote')}</small></p>
    </div>
  );
}

/**
 * Colour sets an offer completes for, or breaks up for, `seat`. With `name` the notes are about that other player
 * ("gives Amaka a full pink set"), which is what the person building an offer needs to see before sending it.
 */
export function SetNotes({ state, seat, give, get, name }: { state: GameState; seat: number; give: TradeSide; get: TradeSide; name?: string }) {
  const t = useT();
  const { completes, breaks } = setEffects(state, seat, give.squares, get.squares);
  if (completes.length === 0 && breaks.length === 0) return null;
  return (
    <p className="chips setnotes">
      {completes.map((g) => <span key={`c${g}`} className="chg up">{name ? t('trade.completesFor', { name, group: groupName(g, t) }) : t('trade.completes', { group: groupName(g, t) })}</span>)}
      {breaks.map((g) => <span key={`b${g}`} className="chg down">{name ? t('trade.breaksFor', { name, group: groupName(g, t) }) : t('trade.breaks', { group: groupName(g, t) })}</span>)}
    </p>
  );
}

/** Where a negotiation stands: which round it is, and the offers that came before. Nothing for a first offer. */
export function NegotiationTrail({ state, trade }: { state: GameState; trade: Trade }) {
  const t = useT();
  const n = trade.counters ?? 0;
  if (n === 0) return null;
  const steps = trade.history ?? [];
  return (
    <div className="trail">
      <p className="round"><b>{t('trade.round', { n, max: MAX_COUNTERS })}</b>{n >= MAX_COUNTERS && <> · {t('trade.lastRound')}</>}</p>
      {steps.length > 0 && (
        <details>
          <summary>{t('trade.earlier')}</summary>
          <ol>
            {steps.map((h, k) => (
              <li key={k}>{t('trade.step', { name: state.players[h.from]!.name, give: describeSide(h.give), get: describeSide(h.get) })}</li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

/** A thin bar that empties as the offer runs out of time. */
export function ClockBar({ left, total }: { left: number; total: number }) {
  return <div className={`clockbar${left <= 10 ? ' low' : ''}`} aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, (left / total) * 100))}%` }} /></div>;
}

/** What changed in each side compared with the offer before this one; null when this is the first offer. */
export function changesSince(trade: Trade, seat: number): { mine: SideChange; theirs: SideChange } | null {
  const prev = trade.history?.[trade.history.length - 1];
  if (!prev) return null;
  const me = seat === trade.from ? trade.give : trade.get;
  const them = seat === trade.from ? trade.get : trade.give;
  const myBefore = seat === prev.from ? prev.give : prev.get;
  const theirBefore = seat === prev.from ? prev.get : prev.give;
  const mine = diffSide(myBefore, me); const theirs = diffSide(theirBefore, them);
  return changed(mine) || changed(theirs) ? { mine, theirs } : null;
}
