export type Lang = 'en' | 'pcm' | 'yo' | 'ig' | 'ha';

export interface Settings {
  sound: boolean;
  /** Background music on the game screens. On by default; the player can turn it off in Settings. */
  music: boolean;
  vibration: boolean;
  language: Lang;
  largeText: boolean;
  colourBlind: boolean;
  reduceMotion: boolean;
  readerHints: boolean;
  haptics: boolean;
  dataSaver: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  sound: true, music: true, vibration: true, language: 'en',
  largeText: false, colourBlind: false, reduceMotion: false, readerHints: false, haptics: true, dataSaver: false,
};

const KEY = 'lagos-tycoon:settings:v1';
const LANGS: Lang[] = ['en', 'pcm', 'yo', 'ig', 'ha'];

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const p = JSON.parse(raw) as Partial<Settings>;
    const out = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
      if (k === 'language') { if (LANGS.includes(p.language as Lang)) out.language = p.language as Lang; }
      else if (typeof p[k] === 'boolean') (out[k] as boolean) = p[k] as boolean;
    }
    return out;
  } catch { return DEFAULT_SETTINGS; }
}

export function saveSettings(s: Settings): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode: the choice lasts until the page closes */ }
  applySettings(s);
  window.dispatchEvent(new Event('lagos-settings'));
}

/** Settings that change how every screen looks are written onto <html>, so CSS can read them. */
export function applySettings(s: Settings): void {
  const el = document.documentElement;
  el.dataset.largeText = s.largeText ? 'on' : 'off';
  el.dataset.reduceMotion = s.reduceMotion ? 'on' : 'off';
  el.lang = s.language === 'pcm' ? 'pcm' : s.language;
}

/** Motion is off if the player turned it off here or their device asks for it. */
export function motionAllowed(): boolean {
  if (document.documentElement.dataset.reduceMotion === 'on') return false;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false;
}

/** A short buzz, when the phone can and the player allows it. */
export function buzz(ms = 25): void {
  const s = loadSettings();
  if (!s.vibration || !s.haptics) return;
  try { navigator.vibrate?.(ms); } catch { /* not supported */ }
}
