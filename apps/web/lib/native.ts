import { hostKind } from './lan';
/**
 * The Android app (apps/android) runs the game server on the phone and tells the page where friends can reach it.
 * In a normal browser none of this exists and every function falls back to the page's own address.
 */
interface LagosHostPlugin { status(): Promise<{ origin?: string }> }
/** Added to every page in the app's WebView (MainActivity.java), including the ones from the phone's server. */
interface HostAddress { origin(): string }
declare global { interface Window { Capacitor?: { Plugins?: { LagosHost?: LagosHostPlugin } }; DiceNCardsHost?: HostAddress } }

let cached: string | null = null;
const KEY = 'lagos-tycoon:host-origin';

/** The launcher page may hand over the phone address as ?host=http://192.168.43.1:8787 (kept for the rest of the visit). Only a private http address is accepted. */
function fromLauncher(): string | null {
  try {
    const q = new URLSearchParams(window.location.search).get('host');
    if (q) sessionStorage.setItem(KEY, q);
    const v = sessionStorage.getItem(KEY);
    if (!v) return null;
    const u = new URL(v);
    return u.protocol === 'http:' && hostKind(u.hostname) === 'lan' ? u.origin : null;
  } catch { return null; }
}

/** True when the app can say what the phone's address is right now, so it is worth asking again. */
export const hasLiveOrigin = (): boolean => typeof window !== 'undefined' && !!window.DiceNCardsHost;

const clean = (origin: string | undefined): string | null => (origin && /^http:\/\//.test(origin) ? origin.replace(/\/$/, '') : null);

/** Ask the app for the address other phones should use (http://192.168.43.1:8787). Null outside the app or when the phone has no network. */
export async function loadNativeOrigin(): Promise<string | null> {
  try {
    if (typeof window === 'undefined') return null;
    // Asked every time: the hotspot may have been turned on or off since the app opened.
    if (window.DiceNCardsHost) { cached = clean(window.DiceNCardsHost.origin()); return cached; }
    const plugin = window.Capacitor?.Plugins?.LagosHost;
    if (!plugin) { cached = fromLauncher(); return cached; }
    const { origin } = await plugin.status();
    cached = clean(origin);
  } catch { cached = null; }
  return cached;
}

/** The address friends should open: the phone's own address inside the app, otherwise this page's address. */
export const appOrigin = (): string => cached ?? window.location.origin;

if (typeof window !== 'undefined') void loadNativeOrigin();
