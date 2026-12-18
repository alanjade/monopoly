'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AuthError, authConfigured, cleanEmail, isEmail, requestCode, verifyCode } from '@/lib/auth';
import { syncProfile } from '@/lib/cloud';
import { useT } from '@/lib/use-t';
import type { Key } from '@/lib/i18n';
import { BackLink } from '@/components/BackLink';

/** "Save your progress": email a one-time code, type it in, and the record follows you to other phones. Guests skip it. */
export function SigninScreen() {
  const router = useRouter();
  const t = useT();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Key | null>(null);

  const run = async (job: () => Promise<void>) => {
    setBusy(true); setProblem(null);
    try { await job(); } catch (e) { setProblem(e instanceof AuthError ? e.key : 'err.generic'); } finally { setBusy(false); }
  };
  const sendCode = () => run(async () => { await requestCode(email); setStep('code'); });
  const confirm = () => run(async () => { await verifyCode(email, code); await syncProfile(); router.replace('/profile'); });

  if (!authConfigured()) {
    return (
      <main className="screen dark" style={{ paddingTop: 44 }} aria-label={t('signin.title')}>
        <h1>{t('signin.title')}</h1>
        <p>{t('signin.off')}</p>
        <div className="spacer"><BackLink fallback="/profile" className="btn orange">{t('common.back')}</BackLink></div>
      </main>
    );
  }

  return (
    <main className="screen dark" style={{ paddingTop: 44 }} aria-label={t('signin.title')}>
      <h1>{t('signin.title')}</h1>
      <p>{step === 'email' ? t('signin.sub') : t('signin.sentTo', { email: cleanEmail(email) })}</p>
      {step === 'email' ? (
        <label className="card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 14 }}>{t('signin.email')}</span>
          <input className="name-input" type="email" inputMode="email" autoComplete="email" autoFocus value={email} placeholder="you@example.com"
            onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && isEmail(email) && !busy) void sendCode(); }} />
        </label>
      ) : (
        <label className="card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span style={{ fontSize: 14 }}>{t('signin.code')}</span>
          <input className="name-input" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={8} value={code} placeholder="123456"
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} onKeyDown={(e) => { if (e.key === 'Enter' && code.length >= 6 && !busy) void confirm(); }} />
        </label>
      )}
      {problem && <div className="toast" role="alert">{t(problem)}</div>}
      <div className="spacer" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {step === 'email'
          ? <button className="btn orange" disabled={busy || !isEmail(email)} onClick={() => void sendCode()}>{busy ? t('signin.sending') : t('signin.continue')}</button>
          : <>
              <button className="btn orange" disabled={busy || code.length < 6} onClick={() => void confirm()}>{busy ? t('signin.checking') : t('signin.signIn')}</button>
              <button className="btn ghost" disabled={busy} onClick={() => { setStep('email'); setCode(''); setProblem(null); }}>{t('signin.otherEmail')}</button>
            </>}
        <Link href="/tycoon" className="btn ghost">{t('signin.guest')}</Link>
      </div>
    </main>
  );
}
