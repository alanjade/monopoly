import { APP_UA } from './ads';

/** Where the website sends people to get the Android app. Set NEXT_PUBLIC_APK_URL to host the file elsewhere. */
const DEFAULT_APK_URL = 'https://github.com/jaladedev/monopoly/releases/download/android-latest/dicencards.apk';

export const apkUrl = (): string => (process.env.NEXT_PUBLIC_APK_URL ?? '').trim() || DEFAULT_APK_URL;

/** Whether to offer the download: not inside the app itself, not in an installed home-screen app, and not on an iPhone or iPad (an APK is Android only). */
export function canOfferApk(w: { navigator: { userAgent: string }; Capacitor?: { isNativePlatform?: () => boolean }; matchMedia?: (q: string) => { matches: boolean } }): boolean {
  if (w.Capacitor?.isNativePlatform?.() || w.navigator.userAgent.includes(APP_UA)) return false;
  if (w.matchMedia?.('(display-mode: standalone)').matches === true) return false;
  return !/iPhone|iPad|iPod/i.test(w.navigator.userAgent);
}
