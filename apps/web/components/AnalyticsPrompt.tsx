'use client';

import { useEffect, useState } from 'react';
import { analyticsConfigured, dntOn, getConsent, setConsent, startAnalytics } from '@/lib/analytics';
import { useT } from '@/lib/use-t';

/** Asks once, on the game list, whether to share anonymous usage. Not shown where analytics is off, or once answered. */
export function AnalyticsPrompt() {
  const t = useT();
  const [ask, setAsk] = useState(false);
  useEffect(() => { setAsk(analyticsConfigured() && !dntOn() && getConsent() === null); }, []);
  if (!ask) return null;
  const answer = (c: 'yes' | 'no') => { setConsent(c); setAsk(false); if (c === 'yes') startAnalytics(); };
  return (
    <section className="card analytics-ask" aria-label={t('analytics.title')}>
      <b>{t('analytics.title')}</b>
      <p style={{ fontSize: 13, margin: '6px 0 10px' }}>{t('analytics.body')}</p>
      <div className="btns">
        <button className="btn ghost" style={{ minHeight: 44 }} onClick={() => answer('no')}>{t('analytics.no')}</button>
        <button className="btn orange" style={{ minHeight: 44 }} onClick={() => answer('yes')}>{t('analytics.yes')}</button>
      </div>
    </section>
  );
}
