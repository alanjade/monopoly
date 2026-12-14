import { useState } from 'react';
import Link from 'next/link';
import { CARDS } from '@lagos/engine';
import type { BotLevel, Card, DeckName, GameState } from '@lagos/engine';
import { Dot } from './ui';
import { useT } from '@/lib/use-t';
import { cardText, cardTitle } from '@/lib/card-i18n';
import { translateLog } from '@/lib/log-i18n';
import type { T } from '@/lib/i18n';
import { TokenBadge } from '../TokenIcon';

const BOT_LEVELS: BotLevel[] = ['cautious', 'balanced', 'aggressive'];

export function PauseScreen({ state, seat, canManage, onResume, onLog, onDeck, onManage, onLeave, onResign, bots, onBotLevel }: {
  state: GameState; seat: number; canManage: boolean;
  onResume: () => void; onLog: () => void; onDeck: () => void; onManage: () => void; onLeave: () => void;
  /** Online games only: leave for good. Asks to confirm first. */
  onResign?: () => void;
  /** Games on this phone: the bots at the table and their levels, which can be changed from here. */
  bots?: { seat: number; level: BotLevel }[];
  onBotLevel?: (seat: number, level: BotLevel) => void;
}) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const row = { color: 'inherit', textDecoration: 'none', background: 'none', border: 0, width: '100%', fontSize: 15, textAlign: 'left' as const };
  return (
    <main className="screen dark" style={{ paddingTop: 44 }} aria-label={t('pause.title')}>
      <h1>{t('pause.title')}</h1>
      <p>{t('pause.sub', { round: state.round, name: state.players[seat]!.name })}</p>
      <div className="card">
        <Link href="/rules" className="row" style={row}><span style={{ flex: 1 }}>{t('pause.rules')}</span><b aria-hidden="true">›</b></Link>
        <Link href="/settings" className="row" style={row}><span style={{ flex: 1 }}>{t('pause.settings')}</span><b aria-hidden="true">›</b></Link>
        <button className="row" style={row} onClick={onLog}><span style={{ flex: 1 }}>{t('pause.log')}</span><b aria-hidden="true">›</b></button>
        <button className="row" style={row} onClick={onDeck}><span style={{ flex: 1 }}>{t('pause.deck')}</span><b aria-hidden="true">›</b></button>
        {canManage && <button className="row" style={row} onClick={onManage}><span style={{ flex: 1 }}>{t('pause.properties')}</span><b aria-hidden="true">›</b></button>}
      </div>
      {bots && bots.length > 0 && onBotLevel && (
        <section className="card botlevels" aria-label={t('pause.botLevel')}>
          <b>{t('pause.botLevel')}</b>
          {bots.map((b) => (
            <div className="row" key={b.seat}>
              <span style={{ flex: 1 }}>{state.players[b.seat]!.name}</span>
              <div className="chips-level" role="group" aria-label={`${t('pause.botLevel')}: ${state.players[b.seat]!.name}`}>
                {BOT_LEVELS.map((l) => <button key={l} className="chip" aria-pressed={b.level === l} onClick={() => onBotLevel(b.seat, l)}>{t(`setup.${l}` as const)}</button>)}
              </div>
            </div>
          ))}
        </section>
      )}
      <div className="spacer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button className="btn orange" autoFocus onClick={onResume}>{t('pause.resume')}</button>
        {onResign ? (confirming
          ? <>
              <p className="center" role="alert">{t('pause.confirm')}</p>
              <button className="btn ghost" onClick={onResign}>{t('pause.yesResign')}</button>
              <button className="btn ghost" onClick={() => setConfirming(false)}>{t('pause.stay')}</button>
            </>
          : <button className="btn ghost" onClick={() => setConfirming(true)}>{t('pause.resign')}</button>)
          : <>
              <button className="btn ghost" onClick={onLeave}>{t('pause.leave')}</button>
              <p className="center">{t('pause.saved')}</p>
            </>}
      </div>
    </main>
  );
}

export function LogScreen({ state, colors, onBack }: { state: GameState; colors: string[]; onBack: () => void }) {
  const t = useT();
  const lines = [...state.log].reverse().filter((l) => l !== ''); // Data saver leaves older lines blank
  const skipped = state.log.length - lines.length;
  return (
    <main className="screen dark" style={{ paddingTop: 44 }} aria-label={t('pause.log')}>
      <h1>{t('pause.log')}</h1>
      <p>{t('menu.logHead', { players: state.players.length, round: state.round })}</p>
      <div className="card" style={{ flex: 1, overflowY: 'auto', maxHeight: 'calc(100dvh - 230px)' }}>
        {lines.length === 0 && <p>{t('menu.logEmpty')}</p>}
        {lines.map((l, i) => {
          const who = state.players.findIndex((p) => l.startsWith(p.name));
          return (
            <div className="row" key={`${state.log.length - i}`} style={{ fontSize: 14, alignItems: 'flex-start' }}>
              {who >= 0 ? <TokenBadge seat={who} color={colors[who] ?? '#999'} /> : <span style={{ width: 28, flex: 'none' }} />}
              <span style={{ flex: 1 }}>{translateLog(t, l)}</span>
            </div>
          );
        })}
      </div>
      {skipped > 0 && <p style={{ fontSize: 12 }}>{t('menu.logSkipped', { n: skipped })}</p>}
      <button className="btn orange" onClick={onBack}>{t('menu.backGame')}</button>
    </main>
  );
}

const tagOf = (c: Card, t: T): string => (c.effect.k === 'keep' ? t('menu.tagKeep') : c.deck === 'goslow' ? t('menu.tagGoslow') : t('menu.tagCommunity'));
const DECKS: { id: DeckName; name: 'menu.deckGoslow' | 'menu.deckOwambe' }[] = [{ id: 'goslow', name: 'menu.deckGoslow' }, { id: 'owambe', name: 'menu.deckOwambe' }];

/** Every card in the game, and how many of each deck are still to be drawn. Order and next card are never shown. */
export function DeckScreen({ state, onBack }: { state: GameState; onBack: () => void }) {
  const t = useT();
  return (
    <main className="screen dark" style={{ paddingTop: 44 }} aria-label={t('pause.deck')}>
      <h1>{t('pause.deck')}</h1>
      <p>{t('menu.deckIntro')}</p>
      <div className="card" style={{ overflowY: 'auto', maxHeight: 'calc(100dvh - 250px)' }}>
        {DECKS.map((d) => {
          const cards = CARDS.filter((c) => c.deck === d.id);
          const held = state.players.reduce((n, p) => n + p.jailCards.filter((x) => x === d.id).length, 0);
          const left = state.decks[d.id].draw.length;
          return (
            <section key={d.id} aria-label={t('menu.deckAria', { deck: t(d.name) })}>
              <h2 style={{ fontSize: 16, padding: '6px 0' }}>{t('menu.deckLeft', { deck: t(d.name), left, total: cards.length - held })}</h2>
              {cards.map((c) => (
                <div className="row" key={c.id} style={{ alignItems: 'flex-start' }}>
                  <span className="tag" style={{ minWidth: 92, textAlign: 'center', flex: 'none' }}>{tagOf(c, t)}</span>
                  <span style={{ flex: 1, fontSize: 14 }}><b>{cardTitle(t, c)}</b><span className="sub">{cardText(t, c)}</span></span>
                </div>
              ))}
            </section>
          );
        })}
      </div>
      <p>{t('menu.deckNote')}</p>
      <button className="btn orange spacer" onClick={onBack}>{t('prop.backBoard')}</button>
    </main>
  );
}
