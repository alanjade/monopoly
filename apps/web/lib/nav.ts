/**
 * Where Back goes. A screen's Back used to be a fixed link ("/", "/online", ...), which was wrong whenever the screen was
 * reached from somewhere else (Profile from Settings, Tournament from a game's online page, a limit screen from a room).
 * Now Back returns to the screen the person came from, and only uses the fixed link when this app has no earlier screen
 * in the tab (a page opened directly, or from another site).
 */
const KEY = 'lt:nav-depth';

/** Count a screen shown in this tab. Called once per route change. */
export function noteScreen(): void {
  try { window.sessionStorage.setItem(KEY, String(Number(window.sessionStorage.getItem(KEY) ?? '0') + 1)); } catch { /* private window: Back uses the fixed link */ }
}

/** Is there an earlier screen of this app in the tab's history? */
export function canGoBack(): boolean {
  try { return Number(window.sessionStorage.getItem(KEY) ?? '0') > 1 && window.history.length > 1; } catch { return false; }
}
