'use client';

import Link from 'next/link';
import { BOARD } from '@lagos/engine';
import type { GameState } from '@lagos/engine';
import { Line, Screen } from './ui';
import { naira } from '@/lib/geo';
import { useT } from '@/lib/use-t';
import { TokenBadge } from '../TokenIcon';

export function GameOverScreen({ state, colors, bots }: { state: GameState; colors: string[]; bots: boolean[] }) {
  const t = useT();
  // Winner first, then whoever lasted longest.
  const ranked = state.players
    .map((p, i) => ({ p, i }))
    .sort((a, b) => Number(b.i === state.winner) - Number(a.i === state.winner) || (b.p.bankruptRound ?? 0) - (a.p.bankruptRound ?? 0));
  const landlord = [...state.players].sort((a, b) => (b.rentCollected ?? 0) - (a.rentCollected ?? 0))[0]!;
  const lastOut = Math.max(...state.players.map((p) => p.bankruptRound ?? 0));
  return (
    <Screen tone="dark">
      <div className="center" style={{ marginTop: 12 }}>
        <div className="hero" aria-hidden="true">🏆</div>
        <p>{t('over.round', { round: state.round })}</p>
        <h1>{t('over.owns', { name: state.players[state.winner!]!.name })}</h1>
        {lastOut > 0 && <p style={{ marginTop: 6 }}>{t('over.last', { round: lastOut })}</p>}
      </div>
      <div className="card">
        {ranked.map(({ p, i }, n) => (
          <div className="row" key={p.id}>
            <TokenBadge seat={i} color={colors[i]!} />
            <span style={{ flex: 1 }}>{n + 1}. {p.name}{bots[i] ? ` ${t('auction.bot')}` : ''}</span>
            {p.bankrupt ? <span className="tag out">{p.bankruptRound ? t('over.bankruptRound', { round: p.bankruptRound }) : t('over.bankrupt')}</span> : <b>{naira(p.cash)}</b>}
          </div>
        ))}
      </div>
      {((landlord.rentCollected ?? 0) > 0 || state.biggestBuy) && (
        <div className="card">
          {(landlord.rentCollected ?? 0) > 0 && <Line label={t('over.mostRent')}>{landlord.name} {naira(landlord.rentCollected!)}</Line>}
          {state.biggestBuy && <Line label={t('over.biggest')}>{BOARD[state.biggestBuy.square]!.name} {naira(state.biggestBuy.price)}{state.biggestBuy.by !== undefined && state.players[state.biggestBuy.by] ? ` (${state.players[state.biggestBuy.by]!.name})` : ''}</Line>}
        </div>
      )}
      <Link href="/setup" className="btn orange spacer">{t('over.again')}</Link>
      <Link href="/tycoon" className="btn ghost">{t('over.home')}</Link>
    </Screen>
  );
}
