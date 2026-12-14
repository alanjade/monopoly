'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '@/lib/use-t';
import type { Key } from '@/lib/i18n';

const STEPS: { title: Key; text: Key }[] = [
  { title: 'tut.s1T', text: 'tut.s1X' },
  { title: 'tut.s2T', text: 'tut.s2X' },
  { title: 'tut.s3T', text: 'tut.s3X' },
  { title: 'tut.s4T', text: 'tut.s4X' },
];

export function TutorialPage() {
  const t = useT();
  const router = useRouter();
  const [n, setN] = useState(0);
  const step = STEPS[n]!;
  const last = n === STEPS.length - 1;
  const done = () => router.push('/tycoon');
  return (
    <main className="screen dark" style={{ paddingTop: 44 }}>
      <p>{t('tut.quick', { n: n + 1, total: STEPS.length })}</p>
      <h1>{t('home.howto')}</h1>
      <div className="card center" style={{ padding: '34px 20px' }} aria-live="polite">
        <div className="step-no" aria-hidden="true">{n + 1}</div>
        <h2 style={{ marginTop: 14 }}>{t(step.title)}</h2>
        <p style={{ marginTop: 8, fontSize: 16 }}>{t(step.text)}</p>
      </div>
      <div className="dots" aria-hidden="true">{STEPS.map((_, i) => <span key={i} className={i === n ? 'on' : ''} />)}</div>
      <div className="btns spacer">
        {!last && <button className="btn ghost" onClick={done}>{t('tut.skip')}</button>}
        {n > 0 && <button className="btn ghost" onClick={() => setN(n - 1)}>{t('common.back')}</button>}
        <button className="btn orange" onClick={() => (last ? done() : setN(n + 1))}>{last ? t('tut.play') : t('tut.next')}</button>
      </div>
    </main>
  );
}
