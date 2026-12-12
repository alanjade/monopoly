import type { GameState } from '@lagos/engine';
import { loadSettings } from './settings';
import { makeT } from './i18n';
import { translateLog } from './log-i18n';

/** Speak new game log lines through the page's live region, when Screen reader hints is on. */
export function announceNew(prev: GameState | null, next: GameState): void {
  try {
    if (!prev || next.log.length <= prev.log.length || !loadSettings().readerHints) return;
    const el = document.getElementById('sr-live');
    if (!el) return;
    const t = makeT(loadSettings().language);
    const text = next.log.slice(prev.log.length).filter(Boolean).map((l) => translateLog(t, l)).join('. ');
    el.textContent = ''; // clear first so the same sentence is read again
    setTimeout(() => { el.textContent = text; }, 50);
  } catch { /* no document: nothing to announce */ }
}
