'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { DEFAULT_SETTINGS, loadSettings, saveSettings } from '@/lib/settings';
import type { Lang, Settings } from '@/lib/settings';
import { makeT } from '@/lib/i18n';
import { analyticsConfigured, dntOn, getConsent, setConsent } from '@/lib/analytics';
import type { T } from '@/lib/i18n';

/** Draft-then-Save, as in the design: nothing changes until Save is tapped. */
function usePrefsDraft(parent: string): [Settings, (p: Partial<Settings>) => void, () => void] {
  const router = useRouter();
  const [draft, setDraft] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => { setDraft(loadSettings()); }, []);
  const save = () => { saveSettings(draft); router.push(parent); };
  return [draft, (p) => setDraft((d) => ({ ...d, ...p })), save];
}

function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="row">
      <span style={{ flex: 1, fontSize: 15 }}>{label}{note && <span className="sub">{note}</span>}</span>
      <button className="toggle" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}

function Shell({ t, title, intro, parent, onSave, children }: { t: T; title: string; intro?: string; /** The page that leads here: Cancel goes to it. */ parent: string; onSave: () => void; children: ReactNode }) {
  return (
    <main className="screen light" style={{ paddingTop: 44 }}>
      <h1>{title}</h1>
      {intro && <p>{intro}</p>}
      {children}
      <div className="btns spacer">
        <Link href={parent} className="btn ghost" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', textDecoration: 'none' }}>{t('common.cancel')}</Link>
        <button className="btn orange" onClick={onSave}>{t('common.save')}</button>
      </div>
    </main>
  );
}

export function SettingsPage() {
  const [s, set, saveSettingsDraft] = usePrefsDraft('/');
  const t = makeT(s.language);
  // Sharing anonymous usage is a choice like the rest of this page: it changes when Save is tapped.
  const [share, setShare] = useState(false);
  const [offered, setOffered] = useState(false);
  const [blocked, setBlocked] = useState(false);
  useEffect(() => { setOffered(analyticsConfigured()); setBlocked(dntOn()); setShare(getConsent() === 'yes'); }, []);
  const save = () => { if (offered && !blocked && share !== (getConsent() === 'yes')) setConsent(share ? 'yes' : 'no'); saveSettingsDraft(); };
  const LABEL: Record<Lang, string> = { en: 'English', pcm: 'Pidgin', yo: 'Yorùbá', ig: 'Igbo', ha: 'Hausa' };
  return (
    <Shell t={t} title={t('settings.title')} intro={t('settings.intro')} parent="/" onSave={save}>
      <div className="card">
        <Switch label={t('settings.sound')} note={t('settings.soundNote')} on={s.sound} onChange={(v) => set({ sound: v })} />
        <Switch label={t('settings.music')} note={t('settings.musicNote')} on={s.music} onChange={(v) => set({ music: v })} />
        <Switch label={t('settings.vibration')} on={s.vibration} onChange={(v) => set({ vibration: v })} />
        {offered && <Switch label={t('analytics.setting')} note={blocked ? t('analytics.dnt') : t('analytics.settingNote')} on={share && !blocked} onChange={(v) => { if (!blocked) setShare(v); }} />}
        <Link href="/profile" className="row" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('home.profile')}</span><b>›</b>
        </Link>
        <Link href="/language" className="row" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('settings.language')}</span><b>{LABEL[s.language]} ›</b>
        </Link>
        <Link href="/access" className="row" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('settings.access')}</span><b>›</b>
        </Link>
        <Link href="/rules" className="row" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('settings.rules')}</span><b>›</b>
        </Link>
        <Link href="/privacy" className="row" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span style={{ flex: 1, fontSize: 15 }}>{t('settings.privacy')}</span><b>›</b>
        </Link>
      </div>
    </Shell>
  );
}

const LANGS: { id: Lang; name: string; note?: 'lang.default' | 'lang.naija' }[] = [
  { id: 'en', name: 'English', note: 'lang.default' },
  { id: 'pcm', name: 'Pidgin', note: 'lang.naija' },
  { id: 'yo', name: 'Yorùbá' },
  { id: 'ig', name: 'Igbo' },
  { id: 'ha', name: 'Hausa' },
];

export function LanguagePage() {
  const [s, set, save] = usePrefsDraft('/settings');
  const t = makeT(s.language); // the screen switches as soon as a language is tapped, before Save
  return (
    <Shell t={t} title={t('lang.title')} intro={t('lang.intro')} parent="/settings" onSave={save}>
      <div className="card" role="radiogroup" aria-label="Language">
        {LANGS.map((l) => (
          <button key={l.id} role="radio" aria-checked={s.language === l.id} className="row lang" onClick={() => set({ language: l.id })}>
            <span style={{ flex: 1, textAlign: 'left', fontSize: 15 }}><b>{l.name}</b>{l.note && <span className="sub">{t(l.note)}</span>}</span>
            <span className="radio" aria-hidden="true" />
          </button>
        ))}
      </div>
    </Shell>
  );
}

export function AccessPage() {
  const [s, set, save] = usePrefsDraft('/settings');
  const t = makeT(s.language);
  return (
    <Shell t={t} title={t('access.title')} parent="/settings" onSave={save}>
      <div className="card">
        <Switch label={t('access.largeText')} on={s.largeText} onChange={(v) => set({ largeText: v })} />
        <Switch label={t('access.colourBlind')} note={t('access.colourBlindNote')} on={s.colourBlind} onChange={(v) => set({ colourBlind: v })} />
        <Switch label={t('access.reduceMotion')} note={t('access.reduceMotionNote')} on={s.reduceMotion} onChange={(v) => set({ reduceMotion: v })} />
        <Switch label={t('access.reader')} on={s.readerHints} onChange={(v) => set({ readerHints: v })} />
        <Switch label={t('access.haptics')} note={t('access.hapticsNote')} on={s.haptics} onChange={(v) => set({ haptics: v })} />
        <Switch label={t('access.dataSaver')} note={t('access.dataSaverNote')} on={s.dataSaver} onChange={(v) => set({ dataSaver: v })} />
      </div>
    </Shell>
  );
}
