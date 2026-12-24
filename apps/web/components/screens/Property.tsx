'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';
import { BOARD, HOUSE_COST, MAX_HOUSES, groupMembers, mortgageValue, rentTable, unmortgageCost } from '@lagos/engine';
import type { Action, GameState } from '@lagos/engine';
import { Alert, Dot, Line, Screen } from './ui';
import { naira } from '@/lib/geo';
import { bandInk, groupName, hasFullSet, holdingSummary, levelText, netWorth, squareColor } from '@/lib/property';
import { useT } from '@/lib/use-t';
import type { T } from '@/lib/i18n';
import { ownedBy, tradePartners } from '@/lib/trade';

interface Props { state: GameState; seat: number; send: (a: Action) => void; toast: string | null }

/** "Own all 3 pink streets to build" for the set the player is closest to completing. */
function setHint(state: GameState, seat: number, t: T): string | null {
  const groups = [...new Set(ownedBy(state, seat).map((i) => BOARD[i]!.group).filter((g): g is string => !!g))];
  const missing = groups
    .map((g) => ({ g, size: groupMembers(g).length, short: groupMembers(g).filter((i) => state.holdings[i]?.owner !== seat).length }))
    .filter((x) => x.short > 0)
    .sort((a, b) => a.short - b.short)[0];
  if (!missing || groups.some((g) => hasFullSet(state, seat, g))) return null;
  return t('prop.hint', { size: missing.size, color: groupName(missing.g, t), short: missing.short });
}

function PortfolioList({ state, seat, send, onDeed, onBuild, selected }: {
  state: GameState; seat: number; send: (a: Action) => void;
  onDeed: (square: number) => void; onBuild: (group: string, square: number) => void; selected?: number | null;
}) {
  const t = useT();
  const mine = ownedBy(state, seat);
  return (
    <div className="card plist">
      {mine.length === 0 && <p>{t('prop.none')}</p>}
      {mine.map((i) => {
        const sq = BOARD[i]!; const h = state.holdings[i]!;
        return (
          <div className="row" key={i}>
            <Dot color={squareColor(sq)} />
            <button className="name" aria-pressed={selected === undefined ? undefined : selected === i} onClick={() => onDeed(i)} aria-label={t('prop.deedAria', { name: sq.name })}>
              <b>{sq.name}</b><small className="sub">{holdingSummary(state, i, t)}</small>
            </button>
            {h.mortgaged ? (
              <button className="btn small ghost" disabled={state.players[seat]!.cash < unmortgageCost(sq.price!)} onClick={() => send({ type: 'UNMORTGAGE', square: i })} aria-label={t('prop.unmortAria', { name: sq.name, cost: naira(unmortgageCost(sq.price!)) })}>{t('prop.unmortgage')}</button>
            ) : sq.kind === 'prop' && (
              <button className="btn small ghost" disabled={!hasFullSet(state, seat, sq.group!)} onClick={() => onBuild(sq.group!, i)} aria-label={t('prop.buildAria', { name: sq.name })}>{t('prop.build')}</button>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PortfolioScreen({ state, seat, send, toast, onDeed, onBuild, onTrade, onBack }: Props & {
  onDeed: (square: number) => void; onBuild: (group: string, square: number) => void; onTrade: () => void; onBack: () => void;
}) {
  const t = useT();
  const mine = ownedBy(state, seat);
  const hint = setHint(state, seat, t);
  const canTrade = state.phase !== 'debt' && tradePartners(state, seat).length > 0;
  return (
    <Screen tone="light" className="property" label={t('controls.properties')}>
      <h1>{t('controls.properties')}</h1>
      <p>{mine.length === 1 ? t('prop.summaryOne', { worth: naira(netWorth(state, seat)) }) : t('prop.summaryMany', { n: mine.length, worth: naira(netWorth(state, seat)) })}</p>
      <PortfolioList state={state} seat={seat} send={send} onDeed={onDeed} onBuild={onBuild} />
      {hint && <div className="card note">{hint}</div>}
      <Alert text={toast} />
      <div className="actionbar">
        <div className="btns">
          <button className="btn ghost" onClick={onBack}>{t('prop.backBoard')}</button>
          <button className="btn orange" disabled={!canTrade} onClick={onTrade}>{t('controls.trade')}</button>
        </div>
      </div>
    </Screen>
  );
}

/** Tablet: the list on the left, the selected deed or the build controls on the right. */
export function PortfolioSplit({ state, seat, send, toast, initial, onTrade, onBack }: Props & {
  initial: { square: number | null; group: string | null; focus?: number | null }; onTrade: () => void; onBack: () => void;
}) {
  const t = useT();
  const mine = ownedBy(state, seat);
  const [sel, setSel] = useState<number | null>(initial.square);
  const [group, setGroup] = useState<string | null>(initial.group);
  const [focus, setFocus] = useState<number | null>(initial.focus ?? null);
  const openBuild = (g: string, sq: number) => { setFocus(sq); setGroup(g); };
  const square = sel !== null && mine.includes(sel) ? sel : (mine[0] ?? null);
  const hint = setHint(state, seat, t);
  const canTrade = state.phase !== 'debt' && tradePartners(state, seat).length > 0;
  const showDeed = (i: number) => { setGroup(null); setSel(i); };
  return (
    <Screen tone="dark" wide className="property" label={t('controls.properties')}>
      <div className="cols">
        <section className="pane">
          <h1>{t('controls.properties')}</h1>
          <p>{mine.length === 1 ? t('prop.summaryOne', { worth: naira(netWorth(state, seat)) }) : t('prop.summaryMany', { n: mine.length, worth: naira(netWorth(state, seat)) })}</p>
          <PortfolioList state={state} seat={seat} send={send} selected={group ? null : square} onDeed={showDeed} onBuild={openBuild} />
          {hint && <div className="card note">{hint}</div>}
        </section>
        <section className="pane">
          {group
            ? <BuildPane key={`${group}:${focus ?? ''}`} state={state} seat={seat} send={send} toast={toast} group={group} square={focus} footer={<button className="btn ghost done" onClick={() => setGroup(null)}>{t('prop.done')}</button>} />
            : square !== null && state.holdings[square]
              ? <DeedPane state={state} seat={seat} send={send} toast={toast} square={square} onBuild={openBuild} />
              : <p>{t('prop.pick')}</p>}
        </section>
      </div>
      <div className="actionbar">
        <div className="btns">
          <button className="btn ghost" onClick={onBack}>{t('prop.backBoard')}</button>
          <button className="btn orange" disabled={!canTrade} onClick={onTrade}>{t('controls.trade')}</button>
        </div>
      </div>
    </Screen>
  );
}

function DeedPane({ state, seat, send, toast, square, onBuild, footer }: Props & { square: number; onBuild: (group: string, square: number) => void; footer?: ReactNode }) {
  const t = useT();
  const sq = BOARD[square]!; const h = state.holdings[square]!;
  const owner = state.players[h.owner]!;
  const rents = sq.kind === 'prop' ? rentTable(square) : [];
  const mine = h.owner === seat;
  return (
    <>
      <div className="card deed">
        <div className="band" style={{ background: squareColor(sq), color: bandInk(sq) }}><small>{t('deed.title')}</small>{sq.name}</div>
        <div className="body">
          {sq.kind === 'prop' && (
            <>
              {rents.map((r, n) => <Line key={n} label={n === 0 ? t('buy.rent') : n === MAX_HOUSES ? t('deed.hotel') : n === 1 ? t('buy.house1') : t('deed.houses', { n })}>{naira(r)}</Line>)}
              <Line label={t('deed.houseCost')}>{naira(HOUSE_COST[sq.group!]!)}</Line>
            </>
          )}
          {sq.kind === 'station' && [25, 50, 100, 200].map((r, n) => <Line key={r} label={n === 0 ? t('deed.station1') : t('buy.stations', { n: n + 1 })}>{naira(r)}</Line>)}
          {sq.kind === 'utility' && <><Line label={t('deed.oneUtil')}>{t('deed.diceX', { n: 4 })}</Line><Line label={t('deed.bothUtil')}>{t('deed.diceX', { n: 10 })}</Line></>}
          <Line label={t('deed.mortgageValue')}>{naira(mortgageValue(sq.price!))}</Line>
        </div>
      </div>
      <p>{t('deed.owner', { name: owner.name })}{h.mortgaged ? t('deed.mortNote') : sq.kind === 'prop' ? (state.rules.buildEvenly === false ? '' : t('deed.evenNote')) : ''}</p>
      <Alert text={toast} />
      <div className="actionbar">
        <div className="btns">
        {mine && (h.mortgaged
          ? <button className="btn ghost" disabled={owner.cash < unmortgageCost(sq.price!)} onClick={() => send({ type: 'UNMORTGAGE', square })}>{t('deed.unmortgageBtn', { cost: naira(unmortgageCost(sq.price!)) })}</button>
          : <button className="btn ghost" disabled={h.houses > 0} onClick={() => send({ type: 'MORTGAGE', square })}>{t('raise.mortgage')}</button>)}
        {mine && sq.kind === 'prop' && <button className="btn orange" disabled={h.mortgaged || !hasFullSet(state, seat, sq.group!)} onClick={() => onBuild(sq.group!, square)}>{t('deed.buildHouse')}</button>}
        </div>
        {footer}
      </div>
    </>
  );
}

export function DeedScreen({ onBack, ...rest }: Props & { square: number; onBuild: (group: string, square: number) => void; onBack: () => void }) {
  const t = useT();
  return (
    <Screen tone="light" className="property" label={t('prop.deedAria', { name: BOARD[rest.square]!.name })}>
      <DeedPane {...rest} footer={<button className="btn ghost" onClick={onBack}>{t('common.back')}</button>} />
    </Screen>
  );
}

/** `square`: the street whose Build button was pressed; the pane opens with that street chosen (when it can take a house). */
function BuildPane({ state, seat, send, toast, group, square, footer }: Props & { group: string; square?: number | null; footer: ReactNode }) {
  const t = useT();
  const members = groupMembers(group);
  const levels = members.map((i) => state.holdings[i]?.houses ?? 0);
  const low = Math.min(...levels); const high = Math.max(...levels);
  const [picked, setPicked] = useState<number | null>(square ?? null);
  const even = state.rules.buildEvenly !== false;
  // Even building: only the lowest streets can take a house, only the highest can give one up.
  // With the rule off, any street below a hotel can take one and any street with houses can give one up.
  const canTake = (n: number) => (even ? levels[n] === low : levels[n]! < MAX_HOUSES);
  const pickedN = picked === null ? -1 : members.indexOf(picked);
  const takeN = pickedN >= 0 && canTake(pickedN) ? pickedN : members.findIndex((_, n) => canTake(n));
  const target = members[takeN >= 0 ? takeN : 0]!;
  const sellFrom = !even && pickedN >= 0 && levels[pickedN]! > 0 ? members[pickedN]! : members[levels.lastIndexOf(high)]!;
  const cost = HOUSE_COST[group]!; const cash = state.players[seat]!.cash;
  const full = even ? low >= MAX_HOUSES : takeN < 0;
  const blocked = members.some((i) => state.holdings[i]?.mortgaged);
  const canBuild = ['roll', 'end'].includes(state.phase) && !full && !blocked && cash >= cost;
  return (
    <div className="build">
      <header className="build-head">
        <h1>{t('build.title', { group: groupName(group, t) })}</h1>
        <p>{even ? t('build.rule') : t('build.ruleFree')}</p>
      </header>
      <div className="card build-list">
        {members.map((i, n) => (
          <div className="row" key={i}>
            <Dot color={squareColor(BOARD[i]!)} />
            <button className="name" aria-pressed={target === i} disabled={!canTake(n)} onClick={() => setPicked(i)}>
              <b>{BOARD[i]!.name}</b><small className="sub">{t('build.each', { level: levelText(levels[n]!, t), cost: naira(cost) })}</small>
            </button>
            <span className="level">{levels[n] === MAX_HOUSES ? 'H' : levels[n]}</span>
          </div>
        ))}
      </div>
      <div className="build-side">
        <div className="card">
          <Line label={t('build.cost')}>{full ? '—' : naira(cost)}</Line>
          <Line label={t('build.cashAfter')}>{full || cash < cost ? naira(cash) : naira(cash - cost)}</Line>
        </div>
        {blocked && <div className="card note">{t('build.unmortgageFirst')}</div>}
        <Alert text={toast} />
        <div className="actionbar">
          <button className="btn orange" disabled={!canBuild} onClick={() => { setPicked(null); send({ type: 'BUILD', square: target }); }}>
            {full ? t('build.allHotels') : t('build.on', { name: BOARD[target]!.name })}
          </button>
          <div className="btns">
            {high > 0 && <button className="btn ghost" onClick={() => send({ type: 'SELL_HOUSE', square: sellFrom })}>{t('build.sell', { name: BOARD[sellFrom]!.name, amount: naira(Math.floor(cost / 2)) })}</button>}
            {footer}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BuildScreen({ onBack, ...rest }: Props & { group: string; square?: number | null; onBack: () => void }) {
  const t = useT();
  return (
    <Screen tone="light" className="property" label={t('build.title', { group: groupName(rest.group, t) })}>
      <BuildPane {...rest} footer={<button className="btn ghost done" onClick={onBack}>{t('prop.done')}</button>} />
    </Screen>
  );
}
