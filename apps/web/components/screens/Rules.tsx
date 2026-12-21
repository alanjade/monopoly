'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { GameState } from '@lagos/engine';
import { BOARD, GO_SALARY, INCOME_TAX_INDEX, INCOME_TAX_PERCENT, JAIL_FEE } from '@lagos/engine';
import { loadSession } from '@/lib/session';
import { naira } from '@/lib/geo';
import { useT } from '@/lib/use-t';

/** What the game enforces. The jackpot, auctions and even building are choices made in Setup before the game starts. */
export function RulesPage() {
  const t = useT();
  /** The page that leads here: the game's pause menu (`?from=play`) or Settings. */
  const [parent, setParent] = useState('/settings');
  useEffect(() => { if (new URLSearchParams(window.location.search).get('from') === 'play') setParent('/play'); }, []);
  const [rules, setRules] = useState<GameState['rules'] | null>(null);
  useEffect(() => { setRules(loadSession()?.state.rules ?? null); }, []);
  const fixed = [
    [t('rules.startL'), t('rules.startT', { amount: naira(GO_SALARY) })],
    [t('rules.buyL'), t('rules.buyT')],
    [t('rules.aucL'), rules?.auctionOnDecline === false ? t('rules.aucOff') : t('rules.aucOn')],
    [t('rules.rentL'), t('rules.rentT')],
    [t('rules.buildL'), rules?.buildEvenly === false ? t('rules.buildAny') : t('rules.buildEven')],
    [t('opt.turnTime'), rules?.turnSeconds ? t('rules.timeOn', { n: rules.turnSeconds }) : t('rules.timeOff')],
    [t('raise.mortgage'), t('rules.mortT')],
    [t('rules.jailL'), t('rules.jailT', { fee: naira(JAIL_FEE) })],
    [t('rules.taxL'), t('rules.taxT', { flat: naira(BOARD[INCOME_TAX_INDEX]!.amount ?? 0), pct: INCOME_TAX_PERCENT })],
    [t('rules.bankL'), t('rules.bankT')],
  ];
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{t('rules.title')}</h1>
      <p>{t('rules.intro')}</p>
      <div className="card">
        {rules !== null && ([
          [t('opt.jackpot'), rules.jackpot], [t('opt.auction'), rules.auctionOnDecline !== false], [t('opt.evenly'), rules.buildEvenly !== false],
        ] as [string, boolean][]).map(([k, on]) => (
          <div className="row" key={k}><span style={{ flex: 1, fontSize: 15 }}>{k}<span className="sub">{t('rules.thisGame')}</span></span><b>{on ? t('rules.on') : t('opt.off')}</b></div>
        ))}
        {fixed.map(([k, v]) => (
          <div className="row" key={k} style={{ alignItems: 'flex-start' }}>
            <b style={{ width: 92, flex: 'none', fontSize: 14, overflowWrap: 'anywhere' }}>{k}</b>
            <span style={{ fontSize: 14 }}>{v}</span>
          </div>
        ))}
      </div>
      <Link href={parent} className="btn orange spacer">{t('common.back')}</Link>
    </main>
  );
}
